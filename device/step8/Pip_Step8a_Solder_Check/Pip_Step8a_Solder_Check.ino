// Pip Step 8a: SOLDER CHECK (Hannah Landau, IPD 5510). Run this before the full Step 8 sketch.
// It tests each soldered part on its own. Open the Serial Monitor at 9600.
//   1. The light shows red, then green, then blue, over and over. Wrong order? A wire is in the wrong hole.
//   2. Press the Diaper changed button: the Serial Monitor prints "Button pressed".
//   3. Every second it prints the CCS811 TVOC number. Hold hand sanitizer near the sensor: the number jumps.
// Library: "SparkFun CCS811 Arduino Library" (Tools > Manage Libraries).
#include <Wire.h>
#include <SparkFunCCS811.h>

CCS811 ccs(0x5B);
const int RED_PIN = 6, GREEN_PIN = 3, BLUE_PIN = 5;   // same pins as Step 6d
const int CHANGED_BTN = 7;                           // the button inside Pip
bool ccsOK = false;
unsigned long lastPrint = 0, lastColor = 0;
int color = 0;

void setColor(int r, int g, int b) { analogWrite(RED_PIN, r); analogWrite(GREEN_PIN, g); analogWrite(BLUE_PIN, b); }

void setup() {
  pinMode(RED_PIN, OUTPUT); pinMode(GREEN_PIN, OUTPUT); pinMode(BLUE_PIN, OUTPUT);
  pinMode(CHANGED_BTN, INPUT_PULLUP);
  Serial.begin(9600);
  delay(1500);
  Wire.begin();
  ccsOK = ccs.begin();
  Serial.println(ccsOK ? "CCS811 found. Good solder joints on the sensor."
                       : "CCS811 NOT found. Check 3.3V, GND, SDA->A4, SCL->A5, the WAK-to-GND bridge, and reflow any dull joints.");
}

void loop() {
  if (millis() - lastColor >= 1000) {                // change color once a second
    lastColor = millis();
    color = (color + 1) % 3;
    if (color == 0) setColor(255, 0, 0);
    if (color == 1) setColor(0, 255, 0);
    if (color == 2) setColor(0, 0, 255);
  }
  if (digitalRead(CHANGED_BTN) == LOW) {             // pressed
    Serial.println("Button pressed");
    while (digitalRead(CHANGED_BTN) == LOW) {}       // wait until I let go
  }
  if (ccsOK && ccs.dataAvailable() && millis() - lastPrint >= 1000) {
    lastPrint = millis();
    ccs.readAlgorithmResults();
    Serial.print("TVOC (ppb): "); Serial.println(ccs.getTVOC());
  }
}
