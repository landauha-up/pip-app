// Pip Step 10: my CCS811 + RGB light, linked to my Pip app (Hannah Landau, IPD 5510)
// Same sensor, light and rules as Step 9. New: every time something happens, Pip tells my app.
//   Over Wi-Fi: Pip sends each event through a free public MQTT server (HiveMQ). Any phone or laptop
//               with my app open and "Over Wi-Fi" turned on gets it.
//   Over USB:   Pip also prints each event as a line like {"pip":"gas"}. In Chrome on my laptop, my app
//               can read these through the USB cable ("By USB cable" in Settings). Backup if Wi-Fi fails.
// Libraries I need (Tools > Manage Libraries): "WiFiNINA", "ArduinoMqttClient".
//
// Wi-Fi: the Nano 33 IoT only joins plain 2.4 GHz password Wi-Fi. School Wi-Fi with a login page won't work,
// so I use my phone's hotspot (iPhone: Settings > Personal Hotspot > turn on "Maximize Compatibility").
//
// Wiring: same as Step 9 (picture Step9_CCS811_RGB_wiring.png).
//   CCS811 3.3V -> + rail, GND -> - rail, SDA -> A4, SCL -> A5, WAK bridged to GND
//   RGB light: red D6, green D3, blue D5 (each through 220 ohm), long leg to GND. Diaper changed button: D7 and GND
//
// My light rules: blinking blue = pairing, then solid blue 3 s | blinking red = gas sensed |
//   solid red = gas stayed 20 s = poop (phone vibrates) | yellow = wet | off = clean. No green.
// Keys in the Serial Monitor: g = fake gas, w = fake wet, p = poop, n = can't right now (pass it on), c = diaper changed, b = pairing

#include <Wire.h>                            // the Nano's I2C wires (SDA on A4, SCL on A5)
#include <WiFiNINA.h>                        // the Nano 33 IoT's Wi-Fi chip
#include <ArduinoMqttClient.h>               // sends messages to the MQTT server my app listens to

// ---------- my own tiny CCS811 reader (no SparkFun library needed; it wouldn't compile on my Nano) ----------
class MiniCCS811 {                           // talks to the CCS811 straight over I2C
 public:
  MiniCCS811(uint8_t a) : addr(a) {}         // remember the sensor's address (0x5B)
  bool begin() {                             // wakes the sensor up; true if it answered
    uint8_t reset[] = {0x11, 0xE5, 0x72, 0x8A};  // the sensor's "software reset" code
    writeReg(0xFF, reset, 4); delay(5);      // reset it so it always starts the same way
    if (readByte(0x20) != 0x81) return false;  // register 0x20 always holds 0x81 on a real CCS811
    if (!(readByte(0x00) & 0x10)) return false;  // no valid app firmware inside
    Wire.beginTransmission(addr); Wire.write(0xF4); Wire.endTransmission();  // APP_START: switch from boot mode to measuring mode
    delay(2);                                // give it a moment
    uint8_t mode = 0x10;                     // drive mode 1 = a new reading every second
    writeReg(0x01, &mode, 1);                // MEAS_MODE register
    return !(readByte(0x00) & 0x01);         // true if the error bit is clear
  }
  bool dataAvailable() { return readByte(0x00) & 0x08; }  // STATUS bit 3 = a new reading is ready
  void readAlgorithmResults() {              // reads eCO2 and TVOC (register 0x02, 4 bytes)
    Wire.beginTransmission(addr); Wire.write(0x02); Wire.endTransmission();
    Wire.requestFrom(addr, (uint8_t)4);      // ask for 4 bytes
    if (Wire.available() < 4) return;        // didn't get them
    co2 = (Wire.read() << 8) | Wire.read();  // eCO2 (ppm)
    tvoc = (Wire.read() << 8) | Wire.read(); // TVOC (ppb)
  }
  uint16_t getTVOC() { return tvoc; }        // the gas number Pip uses
  uint16_t getCO2() { return co2; }          // not used, but handy
  bool checkForStatusError() { return readByte(0x00) & 0x01; }  // STATUS bit 0 = error
 private:
  uint8_t addr; uint16_t tvoc = 0, co2 = 0;  // address and the latest numbers
  uint8_t readByte(uint8_t reg) {            // reads one register
    Wire.beginTransmission(addr); Wire.write(reg); Wire.endTransmission();
    Wire.requestFrom(addr, (uint8_t)1);
    return Wire.available() ? Wire.read() : 0;
  }
  void writeReg(uint8_t reg, uint8_t* d, uint8_t n) {  // writes bytes to a register
    Wire.beginTransmission(addr); Wire.write(reg); for (uint8_t i = 0; i < n; i++) Wire.write(d[i]); Wire.endTransmission();
  }
};

// ---------- settings I can change ----------
const bool USE_WIFI = true;                  // false = USB cable only (Pip never pauses to look for Wi-Fi)
const char* WIFI_NAME = "MY_HOTSPOT_NAME";   // my phone hotspot's name (2.4 GHz). Change this!
const char* WIFI_PASS = "MY_HOTSPOT_PASSWORD"; // my hotspot's password. Change this!
const char* PIP_CODE = "henry-pip-7q2x";     // my Pip's code. It MUST match PIP_CODE at the top of app.js
const char* BROKER = "broker.hivemq.com";    // the free public MQTT server (the app uses the same one)
const int BROKER_PORT = 1883;                // the server's door for boards like mine
const bool USE_MQ2 = true;                   // true = my OLD BIG gas sensor (MQ-2, AO on A0). false = the small CCS811 (A4/A5)
const bool PAD_DIRECT = false;               // true = the water pad's 2 pins go straight to A1 and GND (no little blue board). false = through the blue board (AO to A1)
const bool USE_MOISTURE = true;              // true = read the moisture probe on A1 for yellow (keep it dry at start). false = only the "w" key
const int WET_CHANGE = 100;                  // how far the moisture number has to move from dry to count as wet
const int GAS_RISE = 50;                     // how far TVOC (ppb) has to climb above normal air to count as gas (low = easy to set off). Too jumpy? raise it. Misses sanitizer? lower it
const unsigned long POOP_MS = 20000UL;       // how long gas has to stay high before I call it poop (20 seconds)
const unsigned long WARMUP_MS = 5000UL;      // how long Pip learns normal air at start (5 seconds). False alarms right after start? raise it
const unsigned long REARM_MS = 15000UL;      // after "Diaper changed", how long I ignore gas so I can move the sanitizer away (15 seconds)
const unsigned long PAIR_DEMO_MS = 6000UL;   // how long the pairing blink lasts when I press "b" or hold the button (6 seconds)
const unsigned long PAIRED_SHOW_MS = 3000UL; // how long the light stays solid blue after pairing (3 seconds)
const unsigned long PAIR_HOLD_MS = 3000UL;   // how long I hold the Diaper changed button to start pairing (3 seconds)
const unsigned long HELLO_MS = 5000UL;       // how often Pip tells the app "I'm still here" (every 5 seconds)
const unsigned long RETRY_MS = 30000UL;      // if Wi-Fi drops, how long before Pip tries again (30 seconds)
const int YELLOW_G = 35;                     // how much green goes into my yellow. Still looks green? lower it (25). Looks orange? raise it (50)
const int CHECK_MS = 300;                    // how long each color shows in the start-up color check
const bool COMMON_ANODE = false;             // false = long leg goes to GND (most kits). If colors come out backwards, set true and move the long leg to 3.3V
const char* BABY = "Henry";                  // the baby's name in my scenario

// ---------- my pins ----------
const int RED_PIN = 6;                       // red leg of the RGB light (through a resistor)
const int GREEN_PIN = 3;                     // green leg of the RGB light (through a resistor)
const int BLUE_PIN = 5;                      // blue leg of the RGB light (through a resistor)
const int CHANGED_BTN = 7;                   // the Diaper changed button
const int CANT_BTN = 8;                      // the Can't right now button
const char* CARE[] = {"Dad", "Mom", "Nan"};  // who gets the alert, in order: Dad is on duty, then Mom, then Nan
const int CARE_COUNT = 3;                    // how many people are in that list
const unsigned long PASS_MS = 30000UL;       // no answer for this long = pass to the next person (30 s for my demo; the real Pip waits 2 minutes)
const int GAS_PIN = A0;                      // the MQ-2 gas sensor's AO wire (only if USE_MQ2 is true)
const int WET_PIN = A1;                      // the moisture probe board's AO wire (only if USE_MOISTURE is true)

// ---------- what Pip remembers ----------
MiniCCS811 ccs(0x5B);                            // my CCS811 lives at I2C address 0x5B (SparkFun's default)
WiFiClient net;                              // the Wi-Fi connection
MqttClient mqtt(net);                        // the MQTT messenger that rides on it
String topic;                                // where Pip posts: pip/<my code>/events
bool ccsOK = false;                          // true once the Nano has found the sensor
int tvoc = 0;                                // the newest TVOC number from the sensor (ppb)
int cleanAir = 0;                            // what TVOC reads in clean air (Pip learns this)
int dryLevel = 0;                            // what the moisture probe reads when dry
int moist = 0;                               // the newest moisture number (dry is high, around 1000; wet drops)
bool moistOn = USE_MOISTURE;                 // I can switch the probe on/off with the "m" key without uploading again
unsigned long wetSince = 0;                  // when the probe first looked wet (it has to stay wet 1 second)
bool gasOn = false;                          // true while gas is high but it isn't poop yet (blinking red)
int alertTo = -1;                            // who has the poop alert right now (-1 = nobody, CARE_COUNT = everyone)
unsigned long alertAt = 0;                   // when that person got it
unsigned long cantDownAt = 0;                // when the Can't right now button went down (0 = not pressed)
bool poop = false;                           // true once gas stayed high for 20 seconds (solid red)
bool wetOn = false;                          // true while it's wet (yellow)
bool fakeGas = false;                        // true when I typed "g" to pretend there's gas
bool fakeWet = false;                        // true when I typed "w" to pretend it's wet
int pairMode = 1;                            // 1 = pairing (blinking blue), 2 = just paired (solid blue), 0 = done. Pip starts out pairing
unsigned long pairAt = 0;                    // when the current blue step started
unsigned long gasSince = 0;                  // when gas first went high
unsigned long rearmUntil = 0;                // after a change, Pip ignores gas until this time
unsigned long lastStatus = 0;                // when I last printed the status line
unsigned long lastHello = 0;                 // when Pip last said "I'm still here"
unsigned long lastTry = 0;                   // when Pip last tried to connect
unsigned long btnDownAt = 0;                 // when I started pressing the button (0 = not pressed)
bool warmedUp = false;                       // true once the 5 second warm-up is over
unsigned long warmStart = 0;                 // when the warm-up started (after Wi-Fi, so joining Wi-Fi doesn't eat it)

// ---------- talking to the app ----------
void connectOnline() {                       // joins Wi-Fi and the MQTT server (takes a few seconds; the light pauses)
  lastTry = millis();                        // remember when I tried
  if (!USE_WIFI) return;                     // USB only: skip Wi-Fi
  if (WiFi.status() != WL_CONNECTED) {       // not on Wi-Fi yet
    Serial.print("Joining Wi-Fi "); Serial.println(WIFI_NAME);  // tell me
    WiFi.begin(WIFI_NAME, WIFI_PASS);        // try to join (waits a few seconds)
    if (WiFi.status() != WL_CONNECTED) { Serial.println("Wi-Fi not joined. Check the name, password and 2.4 GHz. USB still works"); return; }  // didn't work
    Serial.print("On Wi-Fi. My IP: "); Serial.println(WiFi.localIP());  // it worked
  }                                          // end of Wi-Fi
  if (!mqtt.connected()) {                   // not talking to the server yet
    mqtt.setId(String("pip-") + PIP_CODE + "-" + String(millis()));  // a name for this board on the server
    if (mqtt.connect(BROKER, BROKER_PORT)) Serial.println("Linked to the app server. Events now go to my app over Wi-Fi");  // it worked
    else { Serial.print("App server didn't answer (error "); Serial.print(mqtt.connectError()); Serial.println("). USB still works"); }  // didn't work
  }                                          // end of server
}                                            // end of connectOnline()

void tellApp(const char* event) {            // sends one event to my app, both ways
  Serial.print("{\"pip\":\""); Serial.print(event); Serial.println("\"}");  // USB: a line like {"pip":"gas"}
  if (mqtt.connected()) {                    // Wi-Fi: only if linked
    mqtt.beginMessage(topic);                // start a message on my topic
    mqtt.print("{\"pip\":\""); mqtt.print(event); mqtt.print("\"}");  // the same little message
    mqtt.endMessage();                       // send it
  }                                          // end of Wi-Fi send
}                                            // end of tellApp()

// ---------- the light ----------
int readMoist() {                            // reads the moisture probe 8 times and averages, so one jumpy reading can't fool me
  if (PAD_DIRECT) return digitalRead(WET_PIN) == HIGH ? 1023 : 0;  // pad alone: dry = 1023, water joins the lines to GND = 0
  long sum = 0;                              // running total
  for (int i = 0; i < 8; i++) sum += analogRead(WET_PIN);  // 8 readings
  return sum / 8;                            // the average
}                                            // end of readMoist()

void setColor(int r, int g, int b) {         // sends one color to my RGB light (0 = off, 255 = full)
  if (COMMON_ANODE) { r = 255 - r; g = 255 - g; b = 255 - b; }  // common anode lights are backwards, so flip them
  analogWrite(RED_PIN, r);                   // how bright the red part is
  analogWrite(GREEN_PIN, g);                 // how bright the green part is
  analogWrite(BLUE_PIN, b);                  // how bright the blue part is
}                                            // end of setColor()

void colorCheck() {                         // start-up check: blinks red, green, blue twice so I can see every leg works
  for (int round = 0; round < 2; round++) {  // do the red-green-blue blink two times
    setColor(255, 0, 0); delay(CHECK_MS);    // red
    setColor(0, 255, 0); delay(CHECK_MS);    // green (only here, as a test; Pip never uses green as a signal)
    setColor(0, 0, 255); delay(CHECK_MS);    // blue
    setColor(0, 0, 0); delay(CHECK_MS / 2);  // short off gap between rounds
  }                                          // end of the two rounds
}                                            // end of colorCheck()

void showLight() {                           // picks ONE color from what Pip knows right now (runs every loop so blinking works)
  bool blinkOn = (millis() / 400) % 2;       // flips on and off about every half second
  if (poop) setColor(255, 0, 0);             // poop: solid red, wins over everything
  else if (pairMode == 1) setColor(0, 0, blinkOn ? 255 : 0);  // pairing: blinking blue
  else if (pairMode == 2) setColor(0, 0, 255);                // just paired: solid blue
  else if (gasOn) {                          // gas sensed, not poop yet: blinking red
    if (blinkOn) setColor(255, 0, 0);        // the "on" half: red
    else if (wetOn) setColor(255, YELLOW_G, 0);   // the "off" half shows yellow if it's wet too
    else setColor(0, 0, 0);                  // otherwise off
  }                                          // end of the gas colors
  else if (wetOn) setColor(255, YELLOW_G, 0);     // wet: yellow (lots of red, a little green)
  else setColor(0, 0, 0);                    // clean: off
}                                            // end of showLight()

// ---------- what happens ----------
void startPairing() {                        // Pip shows pairing again
  pairMode = 1;                              // blinking blue
  pairAt = millis();                         // remember when it started
  Serial.println("Pairing: the light blinks blue");  // tell me
  tellApp("pairing");                        // the app shows "Pairing"
}                                            // end of startPairing()

void paired() {                              // pairing is done
  pairMode = 2; pairAt = millis();           // solid blue for 3 seconds
  Serial.println("Paired. Light: solid blue for 3 seconds");  // tell me
  tellApp("paired");                         // the app shows the device as connected
}                                            // end of paired()

void startPoop() {                           // gas stayed high long enough: it's poop
  poop = true;                               // solid red from now on
  gasOn = false;                             // no longer just "gas sensed"
  Serial.print(BABY); Serial.println(" needs a change (poop). Light: solid red");  // tell me
  tellApp("poop");                           // the app sends the full alert to whoever is closest or on duty
  alertTo = 0; alertAt = millis();           // the alert starts with the person on duty
  Serial.print("Alert sent to "); Serial.print(CARE[0]); Serial.println(" (on duty). Their phone vibrates");  // tell me
}                                            // end of startPoop()

void passAlert(const char* why) {            // the person who has the alert can't take it: pass it on
  if (!poop || alertTo < 0 || alertTo >= CARE_COUNT) return;  // no alert, or everyone already has it
  Serial.print(CARE[alertTo]); Serial.print(why);  // e.g. "Dad can't right now" or "Dad didn't answer in 30 seconds"
  alertTo++;                                 // next person in the list
  alertAt = millis();                        // their clock starts now
  if (alertTo < CARE_COUNT) { Serial.print(". Passing the alert to "); Serial.println(CARE[alertTo]); }  // e.g. "Passing the alert to Mom"
  else Serial.println(". Nobody else is free, so the alert goes to EVERYONE");  // last resort
}                                            // end of passAlert()

void diaperChanged() {                       // someone pressed Diaper changed (Pip never says who)
  poop = false; gasOn = false; wetOn = false; fakeGas = false; fakeWet = false;  // clear everything
  alertTo = -1;                              // nobody has an alert anymore (Pip never says who changed it)
  rearmUntil = millis() + REARM_MS;          // ignore gas for a few seconds while I move the sanitizer away
  Serial.print("Diaper changed. "); Serial.print(BABY); Serial.println(" is all clean. Light: off");  // tell me
  tellApp("changed");                        // every phone shows "Changed at <time>"
}                                            // end of diaperChanged()

void readKeys() {                            // checks if I typed a letter in the Serial Monitor
  while (Serial.available()) {               // for every letter waiting
    char k = Serial.read();                  // read it
    if (k == 'g') { fakeGas = !fakeGas; Serial.println(fakeGas ? "Fake gas ON" : "Fake gas OFF"); }  // pretend gas on or off
    if (k == 'm') { moistOn = !moistOn; Serial.println(moistOn ? "Moisture probe ON" : "Moisture probe OFF"); }  // switch the real probe on or off
    if (k == 'w') { fakeWet = !fakeWet; Serial.println(fakeWet ? "Fake wet ON" : "Fake wet OFF"); }  // pretend wet on or off
    if (k == 'p' && !poop) startPoop();      // jump straight to poop
    if (k == 'n') passAlert(" can't right now");  // same as pressing Can't right now
    if (k == 'c') diaperChanged();           // same as pressing the button
    if (k == 'b') startPairing();            // show pairing again
  }                                          // end of the letters
}                                            // end of readKeys()

void readButton() {                          // short press = Diaper changed, hold 3 s = pairing (never freezes the light)
  bool down = (digitalRead(CHANGED_BTN) == LOW);  // LOW means the button is being pushed
  if (down && btnDownAt == 0) btnDownAt = millis();  // just pressed: remember when
  if (!down && btnDownAt != 0) {             // just let go
    unsigned long held = millis() - btnDownAt;  // how long I held it
    btnDownAt = 0;                           // ready for the next press
    if (held >= PAIR_HOLD_MS) startPairing();  // long hold: pairing
    else if (held > 40) diaperChanged();     // short press (longer than a bounce): diaper changed
  }                                          // end of let go
  bool cantDown = (digitalRead(CANT_BTN) == LOW);  // is Can't right now being pushed?
  if (cantDown && cantDownAt == 0) cantDownAt = millis();  // just pressed
  if (!cantDown && cantDownAt != 0) {        // just let go
    if (millis() - cantDownAt > 40) passAlert(" can't right now");  // a real press (not a bounce): pass it on
    cantDownAt = 0;                          // ready for the next press
  }                                          // end of let go
}                                            // end of readButton()

void readSensor() {                          // gets a new TVOC number when the sensor has one (about once a second)
  if (USE_MQ2) {                             // the old big MQ-2: just read its voltage
    long sum = 0;                            // running total
    for (int i = 0; i < 8; i++) sum += analogRead(GAS_PIN);  // 8 readings
    tvoc = sum / 8;                          // the average (higher = more gas)
    return;                                  // done
  }                                          // end of MQ-2
  if (!ccsOK) return;                        // no sensor found, nothing to read
  if (!ccs.dataAvailable()) return;          // no new number yet
  ccs.readAlgorithmResults();                // ask the sensor for its newest numbers
  tvoc = ccs.getTVOC();                      // keep the TVOC (ppb)
  if (ccs.checkForStatusError()) Serial.println("CCS811 says it has an error. Check the wires and the WAK bridge");  // sensor complained
}                                            // end of readSensor()

void setup() {                               // runs once when Pip turns on
  pinMode(RED_PIN, OUTPUT);                  // the red leg pin sends power out
  pinMode(GREEN_PIN, OUTPUT);                // the green leg pin sends power out
  pinMode(BLUE_PIN, OUTPUT);                 // the blue leg pin sends power out
  if (PAD_DIRECT) pinMode(WET_PIN, INPUT_PULLUP);  // pad alone: the Nano's built-in resistor holds A1 high until water touches the lines
  pinMode(CANT_BTN, INPUT_PULLUP);           // the Can't right now button listens too
  pinMode(CHANGED_BTN, INPUT_PULLUP);        // the button pin listens, using the Nano's built-in resistor
  colorCheck();                              // blink red, green, blue twice so I know all three colors work
  setColor(0, 0, 255);                       // blue while I start up
  Serial.begin(9600);                        // talk to the Serial Monitor (and the app over USB)
  delay(1500);                               // give the Serial Monitor a moment to open
  topic = String("pip/") + PIP_CODE + "/events";  // my topic, e.g. pip/henry-pip-7q2x/events
  Wire.begin();                              // start the I2C wires
  if (USE_MQ2) { ccsOK = true; Serial.println("Using the MQ-2 gas sensor on A0. Learning normal air for 5 seconds"); }  // old big sensor
  else ccsOK = ccs.begin();                  // look for the CCS811
  if (!USE_MQ2 && ccsOK) Serial.println("CCS811 found. Learning normal air for 5 seconds (the light blinks blue like pairing)");  // good news
  else if (!USE_MQ2) Serial.println("CCS811 NOT found. Check 3.3V, GND, SDA->A4, SCL->A5, the WAK-to-GND bridge, and reflow any dull joints");  // what to check
  if (USE_MOISTURE) dryLevel = readMoist();  // learn what dry reads (keep the probe dry at start)
  if (USE_MOISTURE) { Serial.print("Moisture dry reads "); Serial.println(dryLevel); }  // tell me (if this is far below 1000, the probe may be unplugged or already wet)
  connectOnline();                           // join Wi-Fi and the app server
  Serial.println("Keys: g = fake gas, w = fake wet, m = moisture probe on/off, p = poop, c = diaper changed, b = pairing");  // reminder of my keys
  pairAt = millis();                         // Pip starts out pairing (blinking blue) while the sensor warms up
  warmStart = millis();                      // the 5 second warm-up starts now
  tellApp("pairing");                        // the app shows "Pairing"
}                                            // end of setup()

void loop() {                                // runs over and over
  unsigned long now = millis();              // the time right now
  mqtt.poll();                               // keeps the link to the server alive
  if (USE_WIFI && (WiFi.status() != WL_CONNECTED || !mqtt.connected()) && now - lastTry >= RETRY_MS) connectOnline();  // lost Wi-Fi? try again now and then
  readKeys();                                // letters I typed
  readButton();                              // the Diaper changed and Can't right now buttons
  if (poop && alertTo >= 0 && alertTo < CARE_COUNT && millis() - alertAt >= PASS_MS) passAlert(" didn't answer in 30 seconds");  // nobody answered: pass it on
  readSensor();                              // a new TVOC number, if there is one

  // --- pairing and warm-up ---
  if (!warmedUp) {                           // still warming up
    cleanAir = tvoc;                         // learn normal air while warming up
    if (now - warmStart >= WARMUP_MS) {                  // warm-up is over
      warmedUp = true;                       // start watching for gas
      Serial.print("Ready. Clean air reads "); Serial.print(cleanAir); Serial.println(" ppb");  // tell me
      paired();                              // solid blue for 3 seconds, then off
    }                                        // end of warm-up over
  } else if (pairMode == 1 && now - pairAt >= PAIR_DEMO_MS) paired();  // a later pairing blink is done
  if (pairMode == 2 && now - pairAt >= PAIRED_SHOW_MS) pairMode = 0;  // solid blue shown long enough: back to normal

  // --- wet ---
  if (moistOn) moist = readMoist();          // a fresh moisture number
  bool probeWet = moistOn && (moist < dryLevel - WET_CHANGE);  // wet makes the number DROP below dry
  if (!probeWet) wetSince = 0;               // looks dry: reset the 1 second clock
  else if (wetSince == 0) wetSince = now;    // just started looking wet: start the clock
  bool wetNow = fakeWet || (probeWet && now - wetSince >= 1000);  // wet only if it stayed wet 1 second (ignores flickers)
  if (wetNow && !wetOn) { wetOn = true; Serial.print(BABY); Serial.println(gasOn ? ": moisture and passing gas. Light: blinking red + yellow" : " is a little wet. Light: yellow"); tellApp("wet"); }  // just got wet
  if (!wetNow && wetOn) { wetOn = false; Serial.println("Dry again"); tellApp("dry"); }  // dried (or I turned fake wet off)

  // --- gas and poop ---
  if (warmedUp && now >= rearmUntil) {       // only watch once warmed up and not right after a change
    if (rearmUntil != 0) { cleanAir = tvoc; rearmUntil = 0; Serial.println("Watching again"); }  // after a change, today's air is the new clean air
    bool gasHigh = fakeGas || (ccsOK && tvoc >= cleanAir + GAS_RISE);  // is there gas right now?
    if (!gasHigh && !gasOn && !poop && tvoc < cleanAir) cleanAir = tvoc;  // the air got even cleaner: follow it down
    if (!poop) {                             // once it's poop, only Diaper changed clears it
      if (gasHigh && !gasOn) {               // gas just went high
        gasOn = true; gasSince = now;        // start the 20 second clock
        if (wetOn) Serial.println("Moisture and passing gas. Waiting 20 seconds to see if it's poop. Light: blinking red + yellow");  // both at once
        else Serial.println("Gas sensed. Waiting 20 seconds to see if it's just passing gas. Light: blinking red");  // gas only
        tellApp("gas");                      // the app shows gas (quiet, no alert)
      }                                      // end of gas just went high
      if (gasHigh && gasOn && now - gasSince >= POOP_MS) startPoop();  // gas stayed high 20 seconds: poop
      if (!gasHigh && gasOn) { gasOn = false; Serial.println("Gas went away: just passing gas. Light: off"); tellApp("gasgone"); }  // it cleared in time
    }                                        // end of not poop
  }                                          // end of watching

  showLight();                               // update the light (needed for blinking)

  // --- "I'm still here" for the app ---
  if (now - lastHello >= HELLO_MS) { lastHello = now; tellApp("hi"); }  // if these stop, the app says it can't read Pip

  // --- status line once a second ---
  if (now - lastStatus >= 1000) {            // once a second
    lastStatus = now;                        // remember when
    Serial.print("gas "); Serial.print(tvoc);  // the gas number
    Serial.print(" | normal air "); Serial.print(cleanAir);  // what clean air reads
    Serial.print(" | gas at "); Serial.print(cleanAir + GAS_RISE);  // where gas starts counting
    Serial.print(" | moisture "); if (moistOn) Serial.print(moist); else Serial.print("off");  // the moisture number
    Serial.print(" (wet below "); Serial.print(dryLevel - WET_CHANGE); Serial.print(")");  // where wet starts
    Serial.print(" | Wi-Fi "); Serial.print(mqtt.connected() ? "linked" : "off");  // is the app link up?
    Serial.print(" | "); Serial.print(BABY); Serial.print(": ");  // what Pip thinks is going on
    if (poop) Serial.print("POOP");                       // poop wins over everything
    else if (gasOn && wetOn) Serial.print("moisture and passing gas");  // both, until it turns into poop
    else if (gasOn) Serial.print("passing gas");          // gas only
    else if (wetOn) Serial.print("moisture");             // wet only
    else Serial.print("clean");                           // nothing
    Serial.print(" | Light: ");              // what the light is doing
    if (poop) Serial.println("solid red");
    else if (pairMode == 1) Serial.println("blinking blue");
    else if (pairMode == 2) Serial.println("solid blue");
    else if (gasOn) Serial.println(wetOn ? "blinking red + yellow" : "blinking red");
    else if (wetOn) Serial.println("yellow");
    else Serial.println("off");
  }                                          // end of status line
}                                            // end of loop()
