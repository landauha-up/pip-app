# Pip

The app tells the right caregiver when the baby's diaper needs a change, and nobody else has to wake up. The name is set in `app.js` (`const APP`).

Prototype for Hannah Landau's IPD 5510 New Parents project. Live at https://landauha-up.github.io/pip-app/

This version is the refresh after Demo Day feedback. The Demo Day version is kept in [`demo-day-v1/`](demo-day-v1/index.html).

## What changed after Demo Day
1. **Clearer home screen.** The diaper's state comes first, then who's on duty, then when you're next, with a day bar.
2. **Diaper glow.** The diaper turns yellow with droplets for pee, light blue with bubbles for gas (which fades on its own), and navy with a small poop and stink lines for poop. The walkthrough teaches the device light: off when clean, yellow when wet, blinking red for gas, solid red when the gas stays (poop), and blinking blue to pair (then blue for 3 seconds). Pee and gas never send an alert. The clean diaper stays white, even at night.
3. **Closest caregiver.** On the Team page, choose Closest (by Bluetooth) or On schedule. When two people are about as close, whoever is on duty gets the alert. People who are busy in their calendar are skipped. Nan is only alerted when she's on the schedule.
4. **Full-screen alert.** The alert stays up until you tap "I'm on it" or "Can't right now".  The phone vibrates every few seconds until someone answers (Android Chrome; iPhone Safari does not allow web pages to vibrate). The alert says which kind it is (Silent, Vibrating, Sound, or Sound and vibrating) based on the setting. In Settings > What your phone does, choose Silent, Sound, Vibrate or Both separately for pee and poop (defaults: pee Silent, poop Vibrate). With no answer in 2 minutes, it passes to the next person in the backup order.
5. **No Changed button.** Pressing the button on the device marks the change for everyone.
6. **Schedule.** Tap the day bar on Home to open today in the schedule. Faded shifts are suggestions from the last few weeks. Double-tap one to confirm it, or double-tap and drag to confirm everything you highlight. Swipe left or right to move between days or weeks. Drag a shift's edge, and the next shift's edge follows and snaps to 15 minutes. More than one person can be on at once: pick several people when you add a shift, and their shifts sit side by side. Calendar busy times replace the old "Not Mom / Not Dad" buttons. Faded suggestions don't route alerts until someone confirms them; any time without a confirmed shift falls to the admin (Dad) by default.
7. **Walkthrough.** A 14-step setup on first open: what's in the box, charging, pairing (press and hold), putting the device on a diaper, then a tour of the app. The pictures are placeholders until the final device renders are ready. Replay it from Settings.
8. **Night mode** switches on after dark (8 PM to 6 AM), or set it in Settings.

## Trying it out
Henry, Mom, Dad and Nan are a pretend family. No real baby, health or personal data is used. Everything is stored only in the visitor's own browser (localStorage).

The device is simulated in **Settings > Try it out**: pee a little, pee more, gas, poop (sends an alert), the other person answers or passes, press the device button, and disconnect. On the Team page, tap a person's distance (Nearby, In the house, Away) to pretend they moved. Settings > Reset sample data starts over.

## Physical device
The working Arduino prototype of the device (circuit guide and commented code) is in [`device/`](device/README.md). The final CCS811 device can link to this app over Wi-Fi or a USB cable: Settings > Real device (see `device/README.md`, Step 10).

## Files
Plain HTML, CSS and JavaScript, with no build step: `index.html`, `style.css`, `app.js`. `vendor/mqtt.min.js` (MQTT.js 5, MIT license) is loaded only when the Wi-Fi device link is turned on.

AI use: built with Claude Code from Hannah's PRD, brand guide and approved screens.
