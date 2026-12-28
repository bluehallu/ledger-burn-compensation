use ledger_device_sdk::{
    io::{ApduHeader, CommError, Command, Reply},
    nvm::{AtomicStorage, SingleStorage},
};

use crate::display::{self, Page};

pub type Mask = [u8; 1024];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Transfer {
    Receiving = 0,
    Pending = 1,
    Saved = 2,
    Cancelled = 3,
}

pub struct Panel<'a> {
    saved: &'a mut AtomicStorage<Mask>,
    page: Page,
    staging: Mask,
    chunks: u8,
    transfer: Transfer,
    approval_ticks: u8,
}

impl<'a> Panel<'a> {
    pub fn new(saved: &'a mut AtomicStorage<Mask>) -> Self {
        saved.get_or_init(&[0; 1024]);
        Self {
            saved,
            page: Page::Help,
            staging: [0; 1024],
            chunks: 0,
            transfer: Transfer::Receiving,
            approval_ticks: 0,
        }
    }

    fn mask(&self) -> Option<&Mask> {
        let mask = self.saved.get_ref();
        mask.iter().any(|&b| b != 0).then_some(mask)
    }

    pub fn show(&self) -> bool {
        display::show(self.page, self.mask())
    }

    pub fn pending(&self) -> bool {
        self.transfer == Transfer::Pending
    }

    // Only the upload prompt expires. Browsing never advances on a timer.
    pub fn tick(&mut self) -> bool {
        if self.pending() {
            self.approval_ticks -= 1;
            if self.approval_ticks == 0 {
                return self.finish(false);
            }
        }
        true
    }

    pub fn step(&mut self, forward: bool) -> bool {
        if self.pending() {
            return self.finish(false);
        }
        self.page = self.page.step(forward, self.mask().is_some());
        self.show()
    }

    pub fn finish(&mut self, accept: bool) -> bool {
        if accept && self.saved.get_ref() != &self.staging {
            self.saved.update(&self.staging);
        }
        self.transfer = if accept {
            Transfer::Saved
        } else {
            Transfer::Cancelled
        };
        self.staging.fill(0);
        self.approval_ticks = 0;
        self.page = Page::Help;
        self.show()
    }

    fn upload(&mut self, index: u8, data: &[u8]) -> Result<(), Reply> {
        if self.pending() {
            return Err(Reply(0x6985));
        }
        if data.len() != 128 {
            self.chunks = 0;
            return Err(Reply(0x6700));
        }
        if index == 0 {
            self.chunks = 0;
            self.transfer = Transfer::Receiving;
        }
        if index >= 8 || index != self.chunks {
            self.chunks = 0;
            return Err(Reply(0x6b00));
        }
        let offset = usize::from(index) * 128;
        self.staging[offset..offset + 128].copy_from_slice(data);
        self.chunks += 1;
        if self.chunks == 8 {
            self.chunks = 0;
            if self.staging.iter().all(|&b| b == 0) {
                return Err(Reply(0x6b00));
            }
            if !display::prompt() {
                return Err(Reply(0x6f00));
            }
            self.transfer = Transfer::Pending;
            self.approval_ticks = 200;
        }
        Ok(())
    }
}

enum Instruction {
    Info,
    Status,
    Upload(u8),
}

impl TryFrom<ApduHeader> for Instruction {
    type Error = Reply;

    fn try_from(header: ApduHeader) -> Result<Self, Reply> {
        if header.cla != 0xe1 {
            return Err(Reply(0x6e00));
        }
        if header.p2 != 0 {
            return Err(Reply(0x6700));
        }
        match (header.ins, header.p1) {
            (1, 0) => Ok(Self::Info),
            (4, index) => Ok(Self::Upload(index)),
            (7, 0) => Ok(Self::Status),
            (1 | 7, _) => Err(Reply(0x6b00)),
            _ => Err(Reply(0x6d00)),
        }
    }
}

const fn version_byte(value: &str) -> u8 {
    match u8::from_str_radix(value, 10) {
        Ok(byte) => byte,
        Err(_) => panic!("PanelTest version fields must fit in one byte"),
    }
}

const INFO: [u8; 10] = [
    b'P',
    b'N',
    b'L',
    3,
    128,
    64,
    version_byte(env!("CARGO_PKG_VERSION_MAJOR")),
    version_byte(env!("CARGO_PKG_VERSION_MINOR")),
    version_byte(env!("CARGO_PKG_VERSION_PATCH")),
    version_byte(env!("PANEL_API_LEVEL")),
];

pub fn respond(panel: &mut Panel<'_>, command: Command<'_>) -> Result<(), CommError> {
    let status = [panel.transfer as u8];
    let result = command.decode().and_then(|instruction| {
        let data = command.get_data();
        match instruction {
            Instruction::Info if data.is_empty() => Ok(&INFO[..]),
            Instruction::Status if data.is_empty() => Ok(&status[..]),
            Instruction::Upload(index) => {
                panel.upload(index, data)?;
                Ok(&[])
            }
            _ => Err(Reply(0x6700)),
        }
    });
    match result {
        Ok(data) => command.reply(data, Reply(0x9000)),
        Err(status) => command.reply(&[], status),
    }
}
