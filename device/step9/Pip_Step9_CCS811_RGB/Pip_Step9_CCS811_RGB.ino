// Pip Step 9: my CCS811 gas sensor + my RGB light (Hannah Landau, IPD 5510)
// This step is only the new small gas sensor and the light. No Wi-Fi app yet.
// Board: Arduino Nano 33 IoT. Sensor: SparkFun CCS811 Air Quality Breakout (SEN-14193).
// No extra library needed for the sensor: the CCS811 code is built into this sketch (MiniCCS811 below).
//
// My wiring (picture: Step9_CCS811_RGB_wiring.png):
//   CCS811 3.3V -> 3.3V + rail     CCS811 GND -> GND - rail
//   CCS811 SDA  -> A4 (j8)          CCS811 SCL -> A5 (j9)
//   CCS811 WAK  -> bridged to GND on the sensor board (it sleeps if I skip this)
//   RGB light: red leg D6, green leg D3, blue leg D5 (each through its 220 ohm resistor), long leg to GND
//   Diaper changed button (optional in this step): D7 and GND
//
// My light rules (final, same as the app and the one-pager):
//   BLINKING BLUE  = pairing, then SOLID BLUE for 3 seconds when it's done
//   BLINKING RED   = gas sensed (Pip waits to see if it's just passing gas)
//   SOLID RED      = gas stayed high for 20 seconds = poop, needs a change (Dad's phone vibrates)
//   YELLOW         = wet (no moisture sensor in this step, so I fake it with "w")
//   OFF            = clean. There is no green.
//
// Keys I can type in the Serial Monitor (9600 baud, then press Enter):
//   g = fake gas on/off   w = fake wet on/off   p = jump straight to poop
//   c = diaper changed    b = show pairing again

#include <Wire.h>                            // the Nano's I2C wires (SDA on A4, SCL on A5)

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
const int GAS_RISE = 50;                     // how far TVOC (ppb) has to climb above normal air to count as gas (low = easy to set off). Too jumpy? raise it. Misses sanitizer? lower it
const unsigned long POOP_MS = 20000UL;       // how long gas has to stay high before I call it poop (20 seconds)
const unsigned long WARMUP_MS = 5000UL;      // how long Pip learns normal air at start (5 seconds). False alarms right after start? raise it
const unsigned long REARM_MS = 15000UL;      // after "Diaper changed", how long I ignore gas so I can move the sanitizer away (15 seconds)
const unsigned long PAIR_DEMO_MS = 6000UL;   // how long the pairing blink lasts when I press "b" or hold the button (6 seconds)
const unsigned long PAIRED_SHOW_MS = 3000UL; // how long the light stays solid blue after pairing (3 seconds)
const unsigned long PAIR_HOLD_MS = 3000UL;   // how long I hold the Diaper changed button to start pairing (3 seconds)
const int YELLOW_G = 35;                     // how much green goes into my yellow. Still looks green? lower it (25). Looks orange? raise it (50)
const int CHECK_MS = 300;                    // how long each color shows in the start-up color check
const bool COMMON_ANODE = false;             // false = long leg goes to GND (most kits). If colors come out backwards, I set this to true and move the long leg to 3.3V
const char* BABY = "Henry";                  // the baby's name in my scenario
const char* ON_DUTY = "Dad";                 // who is on duty in this demo

// ---------- my pins ----------
const int RED_PIN = 6;                       // red leg of the RGB light (through a resistor)
const int GREEN_PIN = 3;                     // green leg of the RGB light (through a resistor)
const int BLUE_PIN = 5;                      // blue leg of the RGB light (through a resistor)
const int CHANGED_BTN = 7;                   // the Diaper changed button (fine if it isn't plugged in yet)

// ---------- what Pip remembers ----------
MiniCCS811 ccs(0x5B);                            // my CCS811 lives at I2C address 0x5B (SparkFun's default)
bool ccsOK = false;                          // true once the Nano has found the sensor
int tvoc = 0;                                // the newest TVOC number from the sensor (ppb)
int cleanAir = 0;                            // what TVOC reads in clean air (Pip learns this)
bool gasOn = false;                          // true while gas is high but it isn't poop yet (blinking red)
bool poop = false;                           // true once gas stayed high for 20 seconds (solid red)
bool wetOn = false;                          // true while it's wet (yellow). Faked with "w" in this step
bool fakeGas = false;                        // true when I typed "g" to pretend there's gas
int pairMode = 1;                            // 1 = pairing (blinking blue), 2 = just paired (solid blue), 0 = done. Pip starts out pairing
unsigned long pairAt = 0;                    // when the current blue step started
unsigned long gasSince = 0;                  // when gas first went high
unsigned long rearmUntil = 0;                // after a change, Pip ignores gas until this time
unsigned long lastStatus = 0;                // when I last printed the status line
unsigned long lastHelp = 0;                  // when I last printed the "sensor not found" help
unsigned long btnDownAt = 0;                 // when I started pressing the button (0 = not pressed)
bool warmedUp = false;                       // true once the 5 second warm-up is over
unsigned long warmStart = 0;                 // when the warm-up started (after Wi-Fi, so joining Wi-Fi doesn't eat it)

// ---------- the light ----------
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
}                                            // end of startPairing()

void startPoop() {                           // gas stayed high long enough: it's poop
  poop = true;                               // solid red from now on
  gasOn = false;                             // no longer just "gas sensed"
  Serial.print(ON_DUTY); Serial.print(" alert: "); Serial.print(BABY);  // who gets it, and which baby
  Serial.println(" needs a change (poop). The phone vibrates. Light: solid red");  // the full alert
}                                            // end of startPoop()

void diaperChanged() {                       // someone pressed Diaper changed (Pip never says who)
  poop = false; gasOn = false; wetOn = false; fakeGas = false;  // clear everything
  rearmUntil = millis() + REARM_MS;          // ignore gas for a few seconds while I move the sanitizer away
  Serial.print("Diaper changed. "); Serial.print(BABY);  // the message everyone sees
  Serial.println(" is all clean. Light: off. Pip starts watching again in 15 seconds");  // what happens next
}                                            // end of diaperChanged()

void readKeys() {                            // checks if I typed a letter in the Serial Monitor
  while (Serial.available()) {               // for every letter waiting
    char k = Serial.read();                  // read it
    if (k == 'g') { fakeGas = !fakeGas; Serial.println(fakeGas ? "Fake gas ON" : "Fake gas OFF"); }  // pretend gas on or off
    if (k == 'w') {                          // pretend wet on or off
      wetOn = !wetOn;                        // flip it
      if (wetOn) { Serial.print(ON_DUTY); Serial.print(": "); Serial.print(BABY); Serial.println(" is a little wet (quiet heads-up). Light: yellow"); }  // the wet heads-up
      else Serial.println("Fake wet OFF");   // back to dry
    }                                        // end of "w"
    if (k == 'p' && !poop) startPoop();      // jump straight to poop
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
}                                            // end of readButton()

void readSensor() {                          // gets a new TVOC number when the sensor has one (about once a second)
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
  pinMode(CHANGED_BTN, INPUT_PULLUP);        // the button pin listens, using the Nano's built-in resistor
  colorCheck();                              // blink red, green, blue twice so I know all three colors work
  setColor(0, 0, 0);                         // then the light goes off
  Serial.begin(9600);                        // talk to the Serial Monitor
  delay(1500);                               // give the Serial Monitor a moment to open
  Wire.begin();                              // start the I2C wires
  ccsOK = ccs.begin();                       // look for the CCS811
  if (ccsOK) Serial.println("CCS811 found. Learning normal air for 5 seconds (the light blinks blue like pairing)");  // good news
  else Serial.println("CCS811 NOT found. Check 3.3V, GND, SDA->A4, SCL->A5, the WAK-to-GND bridge, and reflow any dull joints");  // what to check
  Serial.println("Keys: g = fake gas, w = fake wet, p = poop, c = diaper changed, b = pairing");  // reminder of my keys
  pairAt = millis();                         // Pip starts out pairing (blinking blue) while the sensor warms up
  warmStart = millis();                      // the 5 second warm-up starts now
}                                            // end of setup()

void loop() {                                // runs over and over
  unsigned long now = millis();              // the time right now
  readKeys();                                // letters I typed
  readButton();                              // the Diaper changed button
  readSensor();                              // a new TVOC number, if there is one

  // --- pairing and warm-up ---
  if (!warmedUp) {                           // still warming up
    cleanAir = tvoc;                         // learn normal air while warming up
    if (now - warmStart >= WARMUP_MS) {                  // warm-up is over
      warmedUp = true;                       // start watching for gas
      pairMode = 2; pairAt = now;            // pairing "done": solid blue for 3 seconds
      Serial.print("Paired and ready. Clean air reads "); Serial.print(cleanAir); Serial.println(" ppb. Light: solid blue, then off");  // tell me
    }                                        // end of warm-up over
  } else {                                   // after warm-up
    if (pairMode == 1 && now - pairAt >= PAIR_DEMO_MS) { pairMode = 2; pairAt = now; Serial.println("Paired. Light: solid blue for 3 seconds"); }  // pairing blink done
  }                                          // end of pairing/warm-up
  if (pairMode == 2 && now - pairAt >= PAIRED_SHOW_MS) pairMode = 0;  // solid blue shown long enough: back to normal

  // --- gas and poop ---
  if (warmedUp && now >= rearmUntil) {       // only watch once warmed up and not right after a change
    if (rearmUntil != 0) { cleanAir = tvoc; rearmUntil = 0; Serial.println("Watching again"); }  // after a change, today's air is the new clean air
    bool gasHigh = fakeGas || (ccsOK && tvoc >= cleanAir + GAS_RISE);  // is there gas right now?
    if (!gasHigh && !gasOn && !poop && tvoc < cleanAir) cleanAir = tvoc;  // the air got even cleaner: follow it down
    if (!poop) {                             // once it's poop, only Diaper changed clears it
      if (gasHigh && !gasOn) {               // gas just went high
        gasOn = true; gasSince = now;        // start the 20 second clock
        Serial.print(ON_DUTY); Serial.println(": gas sensed (quiet heads-up). Waiting 20 seconds to see if it's just passing gas. Light: blinking red");  // the gas heads-up
      }                                      // end of gas just went high
      if (gasHigh && gasOn && now - gasSince >= POOP_MS) startPoop();  // gas stayed high 20 seconds: poop
      if (!gasHigh && gasOn) { gasOn = false; Serial.println("Gas went away: just passing gas. Light: off"); }  // it cleared in time
    }                                        // end of not poop
  }                                          // end of watching

  showLight();                               // update the light (needed for blinking)

  // --- status line once a second ---
  if (now - lastStatus >= 1000) {            // once a second
    lastStatus = now;                        // remember when
    if (!ccsOK && now - lastHelp >= 5000) { lastHelp = now; Serial.println("(Still no CCS811. The fake keys g, w, p, c still work)"); }  // gentle reminder
    Serial.print("TVOC "); Serial.print(tvoc);  // the gas number
    Serial.print(" ppb | clean air "); Serial.print(cleanAir);  // what clean air reads
    Serial.print(" | gas at "); Serial.print(cleanAir + GAS_RISE);  // where gas starts counting
    Serial.print(" | Dad:"); Serial.print(poop ? 2 : 1);  // 1 = on duty, 2 = alerted
    Serial.print(",Mom:0,Nan:0 | Light: ");  // Mom and Nan are off duty in this step
    if (poop) Serial.println("solid red");   // what the light is doing
    else if (pairMode == 1) Serial.println("blinking blue");
    else if (pairMode == 2) Serial.println("solid blue");
    else if (gasOn) Serial.println(wetOn ? "blinking red + yellow" : "blinking red");
    else if (wetOn) Serial.println("yellow");
    else Serial.println("off");
  }                                          // end of status line
}                                            // end of loop()
