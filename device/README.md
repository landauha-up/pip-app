# Pip device MVP (Arduino)

The working breadboard prototype of the Pip diaper sensor, built with an Arduino Nano 33 IoT and kit parts. Nothing is soldered.

- **Circuit guide:** [guide/Pip_Circuit_Guide.pdf](guide/Pip_Circuit_Guide.pdf) shows the breadboard, with a numbered table of what each part is, where it plugs in and what it represents in Pip.
- **Lights:** yellow means gas sensed and blue means moisture sensed. These are quiet heads-ups for the person on duty. Red means poop confirmed (the gas stayed high), which is the real alert and the only one that gets passed on.
- **Buttons:** D8 is "Can't right now" and passes the alert from Dad to Mom, then Nan, then everyone. D7 is "Diaper changed".

## Code, in build order
Every line is commented. Each sketch is its own folder, so it opens directly in the Arduino IDE.

| Sketch | What it adds |
|---|---|
| `arduino/Pip_Step1_Blink` | Checks the Nano and the upload |
| `arduino/Pip_Step2_Lights` | The yellow, blue and red lights, plus the Dad/Mom/Nan status line |
| `arduino/Pip_Step3_Buttons` | "Can't right now" and "Diaper changed" |
| `arduino/Pip_Step4_Sensors` | MQ-2 gas sensor on A0 and the moisture probe on A1 |
| `arduino/Pip_Step5_Full` | The full Pip logic, with no Wi-Fi |
| `arduino/Pip_Step6a_WiFi_Test` | The Nano makes the "Pip" Wi-Fi network |
| `arduino/Pip_Step6b_Phone_App` | **Full version:** the device plus the Pip app on a phone |

## Running the phone app version
1. **Libraries:** install **WiFiNINA** from the Arduino Library Manager.
2. **Upload:** upload `Pip_Step6b_Phone_App`.
3. **Connect a phone:** join the Wi-Fi network **Pip** (password `pipdemo123`), then open http://192.168.4.1.

The phone page is served by the Nano itself, so it works with no internet. The settings at the top of each sketch (the poop time, the pass-on time and the sensitivity) can be changed.

## Final device: CCS811 gas sensor + RGB light (Dec 2026)
| Sketch | What it does |
|---|---|
| `step9/Pip_Step9_CCS811_RGB` | The small CCS811 gas sensor and the RGB light with the final light rules, no app. Wiring: `step9/Step9_CCS811_RGB_wiring.png` |
| `step10/Pip_Step10_App_Link` | **Linked to the live Pip app.** Same as Step 9, and it sends every event to the app |

### Linking the device to the live app (Step 10)
1. **Libraries:** install **WiFiNINA** and **ArduinoMqttClient** (the CCS811 reader is built into the sketch, because the SparkFun library did not compile on the Nano 33 IoT).
2. **Wi-Fi:** at the top of the sketch, set `WIFI_NAME` and `WIFI_PASS` to a 2.4 GHz network with a plain password, such as a phone hotspot (on iPhone, turn on Maximize Compatibility). School Wi-Fi with a sign-in page won't work.
3. **Upload** and open the Serial Monitor at 9600. It should say "Linked to the app server".
4. **In the app:** Settings > Real device > turn on **Over Wi-Fi**. Every phone with this on gets the events.
5. **Backup with no Wi-Fi:** plug the device into a laptop, close the Arduino Serial Monitor, open the app in Chrome, then Settings > Real device > **By USB cable** and pick the board.

The device sends tiny messages (`pairing`, `paired`, `gas`, `gasgone`, `poop`, `wet`, `dry`, `changed`, and `hi` every 5 seconds) through the free public HiveMQ server on the topic `pip/<PIP_CODE>/events`. `PIP_CODE` must match at the top of the sketch and `app.js`. No personal data is sent. If the device stops saying `hi` for 20 seconds, the app shows that it can't read the device.

AI use: I used AI to help refine my thoughts and organize things, including the circuit diagram and the code.
