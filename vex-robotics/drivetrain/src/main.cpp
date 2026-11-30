#pragma region VEXcode Generated Robot Configuration
// Make sure all required headers are included.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>

#include "vex.h"

using namespace vex;

// Brain should be defined by default
brain Brain;

// START V5 MACROS
#define waitUntil(condition)                                                   \
  do {                                                                         \
    wait(5, msec);                                                             \
  } while (!(condition))

#define repeat(iterations)                                                     \
  for (int iterator = 0; iterator < iterations; iterator++)
// END V5 MACROS

// Robot configuration code.
// ratio18_1 = green cartridge (200 RPM)
motor FrontLeft  = motor(PORT1, ratio18_1, true);
motor BackLeft   = motor(PORT2, ratio18_1, true);
motor BackRight = motor(PORT3, ratio18_1, false);
motor FrontRight  = motor(PORT4, ratio18_1, false);

controller Controller1 = controller(primary);

// generating and setting random seed
void initializeRandomSeed() {
  int systemTime = Brain.Timer.systemHighResolution();
  double batteryCurrent = Brain.Battery.current();
  double batteryVoltage = Brain.Battery.voltage(voltageUnits::mV);

  int seed = int(batteryVoltage + batteryCurrent * 100) + systemTime;
  srand(seed);
}

void vexcodeInit() {
  initializeRandomSeed();
}

#pragma endregion VEXcode Generated Robot Configuration

const double FL_DIR = +1.0;
const double FR_DIR = -1.0;
const double BL_DIR = -1.0;
const double BR_DIR = +1.0;

// Rotation contribution of each wheel, derived from its corner and its angle.
// Do not edit these.
const double FL_ROT = (-1.0 - FL_DIR) / 2.0;
const double FR_ROT = ( 1.0 - FR_DIR) / 2.0;
const double BL_ROT = (-1.0 + BL_DIR) / 2.0;
const double BR_ROT = ( 1.0 + BR_DIR) / 2.0;

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------
const double TURN_SIGN    =  1.0;
const double STRAFE_SIGN  =  1.0;

const double DEADBAND     = 5.0;
const double VOLT_PER_PCT = 12.0 / 100.0;
const double LOOP_MSEC    = 20.0;

double deadband(double value) {
  return (fabs(value) > DEADBAND) ? value : 0.0;
}

void normalize(double &fl, double &fr, double &bl, double &br) {
  double peak = fmax(fmax(fabs(fl), fabs(fr)), fmax(fabs(bl), fabs(br)));
  if (peak > 100.0) {
    double k = 100.0 / peak;
    fl *= k; fr *= k; bl *= k; br *= k;
  }
}

void stopDrive() {
  FrontLeft.stop();
  FrontRight.stop();
  BackLeft.stop();
  BackRight.stop();
}

void motorTest() {
  motor *m[4]          = {&FrontLeft, &FrontRight, &BackLeft, &BackRight};
  const char *names[4] = {"FrontLeft", "FrontRight", "BackLeft", "BackRight"};

  for (int i = 0; i < 4; i++) {
    Brain.Screen.clearScreen();
    Brain.Screen.setCursor(1, 1);
    Brain.Screen.print("%s : forward", names[i]);

    m[i]->spin(forward, 3.0, volt);
    wait(2000, msec);
    m[i]->stop();
    wait(1000, msec);
  }

  Brain.Screen.clearScreen();
  Brain.Screen.setCursor(1, 1);
  Brain.Screen.print("test done");
}

void driveUpdate() {
  double drive  = deadband(Controller1.Axis3.position());
  double strafe = deadband(Controller1.Axis4.position()) * STRAFE_SIGN;
  double turn   = deadband(Controller1.Axis1.position()) * TURN_SIGN;

  if (drive == 0.0 && strafe == 0.0 && turn == 0.0) {
    stopDrive();
    return;
  }

  double fl = drive + FL_DIR * strafe + FL_ROT * turn;
  double fr = drive + FR_DIR * strafe + FR_ROT * turn;
  double bl = drive + BL_DIR * strafe + BL_ROT * turn;
  double br = drive + BR_DIR * strafe + BR_ROT * turn;

  normalize(fl, fr, bl, br);

  FrontLeft.spin(forward,  fl * VOLT_PER_PCT, volt);
  FrontRight.spin(forward, fr * VOLT_PER_PCT, volt);
  BackLeft.spin(forward,   bl * VOLT_PER_PCT, volt);
  BackRight.spin(forward,  br * VOLT_PER_PCT, volt);
}


int main() {
  vexcodeInit();

  FrontLeft.setStopping(brake);
  FrontRight.setStopping(brake);
  BackLeft.setStopping(brake);
  BackRight.setStopping(brake);

  Brain.Screen.setCursor(1, 1);
  Brain.Screen.print("FL %+.0f  FR %+.0f", FL_DIR, FR_DIR);
  Brain.Screen.setCursor(2, 1);
  Brain.Screen.print("BL %+.0f  BR %+.0f", BL_DIR, BR_DIR);

  while (true) {
    if (Controller1.ButtonA.pressing()) {
      motorTest();
    } else {
      driveUpdate();
    }
    wait(LOOP_MSEC, msec);
  }
}