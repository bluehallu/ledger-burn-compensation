#![no_std]
#![no_main]

#[cfg(not(ledger_device = "nanosplus"))]
compile_error!("PanelTest targets the Nano S Plus");

mod commands;
mod display;

use commands::{Mask, Panel};
use ledger_device_sdk::{
    buttons::ButtonEvent,
    io::{init_comm, Event},
    nvm::AtomicStorage,
    sys,
    uxapp::{UxEvent, BOLOS_UX_OK},
};

ledger_device_sdk::set_panic!(ledger_device_sdk::exiting_panic);
ledger_device_sdk::define_comm!(COMM);
ledger_device_sdk::nvm_data! {
    static mut MASK: AtomicStorage<Mask> = AtomicStorage::new(&[0; 1024]);
}

#[no_mangle]
extern "C" fn sample_main(arg0: u32) {
    if arg0 != 0 {
        return;
    }

    let comm = init_comm(&COMM);
    // The single app event loop owns the only mutable reference to this storage.
    let saved = unsafe { (*core::ptr::addr_of_mut!(MASK)).get_mut() };
    let mut panel = Panel::new(saved);
    let mut pressed = false;
    let mut running = panel.show();
    while running {
        let was_pending = panel.pending();
        running = match comm.next_event() {
            Event::Command(command) => commands::respond(&mut panel, command).is_ok(),
            Event::Ticker => UxEvent::Event.request() == BOLOS_UX_OK && panel.tick(),
            Event::Button(button) => {
                if UxEvent::Event.request() != BOLOS_UX_OK {
                    break;
                }
                match button {
                    ButtonEvent::LeftButtonPress
                    | ButtonEvent::RightButtonPress
                    | ButtonEvent::BothButtonsPress => {
                        pressed = true;
                        true
                    }
                    _ if !core::mem::take(&mut pressed) => true,
                    ButtonEvent::LeftButtonRelease => panel.step(false),
                    ButtonEvent::RightButtonRelease => panel.step(true),
                    ButtonEvent::BothButtonsRelease if panel.pending() => panel.finish(true),
                    ButtonEvent::BothButtonsRelease => {
                        display::clear();
                        sys::exit_app(0);
                    }
                }
            }
            Event::Internal => true,
        };
        // A held button must not approve a new prompt or change screens on expiry.
        if panel.pending() != was_pending {
            pressed = false;
        }
    }
    display::clear();
    sys::exit_app(1);
}
