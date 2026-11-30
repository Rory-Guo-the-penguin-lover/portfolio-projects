/*----------------------------------------------------------------------------*/
/*                                                                            */
/*    Module:       main.cpp                                                  */
/*    Author:       Pingu                                                     */
/*    Created:      3/17/2026, 12:28:54 PM                                    */
/*    Description:  IQ2 project                                               */
/*                                                                            */
/*----------------------------------------------------------------------------*/
#include "vex.h"

using namespace vex;

// ===================================================
// HARDWARE DEFINITIONS
// ===================================================
vex::brain Brain;
inertial brainInertial = inertial();
controller Controller = controller();

// DT
motor DTL = motor(PORT12, true);
motor DTR = motor(PORT6, false);
smartdrive DT = smartdrive(DTL, DTR, brainInertial, 200);

// Claw motors
motor LCAM = motor(PORT10, false);
motor RCAM = motor(PORT4, true);
motor_group CA = motor_group(LCAM, RCAM);

// Four bar motors
motor LFBM = motor(PORT7, false);
motor RFBM = motor(PORT1, true);
motor_group fourbar = motor_group(LFBM, RFBM);

// Pneumatics
pneumatic LP = pneumatic(PORT2, true);
pneumatic RP = pneumatic(PORT8, false);

// Sensors
touchled L = touchled(PORT3);
distance D = distance(PORT9);

// ===================================================
// CONSTANTS
// ===================================================
// DT settings
const float DRIVE_SPEED = 1.0;
const float TURN_SPEED  = 0.7;
const float REST_ZONE   = 2;

// Claw positions
const int CLAW_REST_POSITION      = 0;
const int CLAW_STACK_POSITION     = 250;
const int CLAW_BEAM_POSITION      = 750;
const int CLAW_TRIANGLE_POSITION  = 140;
const int CLAW_STANDOFF_POSITION  = 315;

// Four bar positions
const int FOUR_BAR_REST_POSITION      = 0;
const int FOUR_BAR_91_POSITION        = 300;
const int FOUR_BAR_121_POSITION       = 595;
const int FOUR_BAR_BEAM_REST_POSITION = 200;

// ===================================================
// CYLINDER ASSIGNMENTS
// RP (PORT8): cylinder1 = rightClaw, cylinder2 = leftClaw
// LP (PORT2): cylinder1 = aligner,   cylinder2 = beamClamp
// ===================================================
vex::cylinderType rightClaw = cylinder1;  // RP (PORT8)
vex::cylinderType leftClaw  = cylinder2;  // RP (PORT8)
vex::cylinderType aligner   = cylinder1;  // LP (PORT2)
vex::cylinderType beamClamp = cylinder2;  // LP (PORT2)

// ===================================================
// GLOBAL STATE VARIABLES
// ===================================================
int  clawPosState  = 0;
bool clawsOpen     = false;
bool leftClawOpen  = false;
bool fourBarUp     = false;
bool beamClampOpen = false;
bool atStandoff    = false;
bool atTriangle    = false;

// Button debouncing
bool clawRestPressed      = false;
bool clawPosPressed       = false;
bool clawsPressed         = false;
bool beamLiftPressed      = false;
bool fourbarTogglePressed  = false;
bool fourbarStatePressed   = false;
bool fourbar91Pressed      = false;
bool clawTrianglePressed   = false;
bool standoffMacroPressed  = false;

// ===================================================
// FUNCTION DECLARATIONS
// ===================================================
void prefunction();

void driverControl();
void controllerMapping();
void checkBattery();
void checkSubsystemPositions();

void CLAW_moveToRest();
void CLAW_cyclePositions();
void CLAW_moveToTriangle();
void CLAW_toggle();
void CLAW_toggleLeft();
void CLAW_standoff();

void FB_moveToRest();
void FB_toggle110Position();
void FB_lowerManual();
void FB_stopManual();
void FB_91Macro();
void FB_toggleBeamClamp();
void FB_moveUp();

// ===================================================
// MAIN
// ===================================================
int main() {
    prefunction();

    vex::thread driver     = thread(driverControl);
    vex::thread battery    = thread(checkBattery);
    vex::thread subsystems = thread(checkSubsystemPositions);

    // Reset pneumatics to known state
    RP.extend(rightClaw);
    RP.extend(leftClaw);
    LP.retract(aligner);
    LP.retract(beamClamp);

    while (true) {
        controllerMapping();
        this_thread::sleep_for(10);
    }
}

// ===================================================
// INITIALIZATION
// ===================================================
void prefunction() {
    // Configure four bar
    fourbar.setVelocity(100, percent);
    fourbar.setMaxTorque(100, percent);
    fourbar.setStopping(hold);

    // Configure claw
    CA.setVelocity(100, percent);
    CA.setMaxTorque(100, percent);
    CA.setStopping(hold);

    // Pump on
    RP.pumpOn();

    L.setColor(red_violet);
}

// ===================================================
// BACKGROUND TASKS
// ===================================================
void driverControl() {
    while (true) {
        float straight = Controller.AxisA.position() * DRIVE_SPEED;
        float turn     = Controller.AxisC.position() * TURN_SPEED;

        if (fabs(straight) > REST_ZONE || fabs(turn) > REST_ZONE) {
            float leftVelocity  = straight + turn;
            float rightVelocity = straight - turn;

            DTL.setVelocity(leftVelocity, percent);
            DTR.setVelocity(rightVelocity, percent);
        } else {
            DTL.setVelocity(0, percent);
            DTR.setVelocity(0, percent);
        }

        DTL.spin(forward);
        DTR.spin(forward);

        vex::wait(20, msec); 
    }
}

void checkBattery() {
    while (true) {
        if (Brain.Battery.capacity() <= 60) {
            Brain.playSound(siren2);
            L.setColor(red);
            vex::wait(500, msec);
            Brain.playSound(siren2);
            L.setColor(colorType::none);
            vex::wait(500, msec);
        }
        vex::wait(5000, msec);
    }
}

void checkSubsystemPositions() {
    while (true) {
        if (CA.position(degrees) < CLAW_REST_POSITION + 50) {
            CA.setStopping(brake);
        } else {
            CA.setStopping(hold);
        }

        if (fourbar.position(degrees) < FOUR_BAR_REST_POSITION + 50) {
            fourbar.setStopping(brake);
        } else {
            fourbar.setStopping(hold);
        }

        wait(50, msec);
    }
}

// ===================================================
// CONTROLLER MAPPING
// ===================================================
void controllerMapping() {
    // LDown: Move claw to rest position
    if (Controller.ButtonLDown.pressing() && !clawRestPressed) {
        clawRestPressed = true;
        CLAW_moveToRest();
    } else if (!Controller.ButtonLDown.pressing()) {
        clawRestPressed = false;
    }

    // LUp: Cycle through claw positions (rest → stack → beam)
    if (Controller.ButtonLUp.pressing() && !clawPosPressed) {
        clawPosPressed = true;
        CLAW_cyclePositions();
    } else if (!Controller.ButtonLUp.pressing()) {
        clawPosPressed = false;
    }

    // R3: Toggle both claws
    if (Controller.ButtonR3.pressing() && !clawsPressed) {
        clawsPressed = true;
        CLAW_toggle();
    } else if (!Controller.ButtonR3.pressing()) {
        clawsPressed = false;
    }

    // L3: Beam lift, or left claw if at triangle
    if (Controller.ButtonL3.pressing() && !beamLiftPressed) {
        beamLiftPressed = true;
        if (atTriangle) {
            CLAW_toggleLeft();
        } else {
            FB_moveUp();
        }
    } else if (!Controller.ButtonL3.pressing()) {
        beamLiftPressed = false;
    }

    // RDown: Toggle beam clamp
    if (Controller.ButtonRDown.pressing() && !fourbarTogglePressed) {
        fourbarTogglePressed = true;
        FB_toggleBeamClamp();
    } else if (!Controller.ButtonRDown.pressing()) {
        fourbarTogglePressed = false;
    }

    // RUp: Toggle four bar position (rest ↔ 121°)
    if (Controller.ButtonRUp.pressing() && !fourbarStatePressed) {
        fourbarStatePressed = true;
        FB_toggle110Position();
    } else if (!Controller.ButtonRUp.pressing()) {
        fourbarStatePressed = false;
    }

    // EUp: Standoff pin macro
    if (Controller.ButtonEUp.pressing() && !standoffMacroPressed) {
        standoffMacroPressed = true;
        CLAW_standoff();
    } else if (!Controller.ButtonEUp.pressing()) {
        standoffMacroPressed = false;
    }

    // EDown: Manual four bar lowering (hold to lower)
    static bool eDownWasPressed = false;
    if (Controller.ButtonEDown.pressing()) {
        if (!eDownWasPressed) {
            FB_lowerManual();
            eDownWasPressed = true;
        }
    } else {
        if (eDownWasPressed) {
            FB_stopManual();
            eDownWasPressed = false;
        }
    }

    // FUp: Four bar 91° alignment macro
    if (Controller.ButtonFUp.pressing() && !fourbar91Pressed) {
        fourbar91Pressed = true;
        FB_91Macro();
    } else if (!Controller.ButtonFUp.pressing()) {
        fourbar91Pressed = false;
    }

    // FDown: Triangle position
    if (Controller.ButtonFDown.pressing() && !clawTrianglePressed) {
        clawTrianglePressed = true;
        CLAW_moveToTriangle();
    } else if (!Controller.ButtonFDown.pressing()) {
        clawTrianglePressed = false;
    }
}

// ===================================================
// CLAW FUNCTIONS
// ===================================================
void CLAW_moveToRest() {
    clawPosState = 0;
    atStandoff   = false;
    atTriangle   = false;
    CA.spinToPosition(CLAW_REST_POSITION, degrees, false);
}

void CLAW_cyclePositions() {
    clawPosState++;
    if (clawPosState > 2) {
        clawPosState = 0;
    }

    switch (clawPosState) {
        case 0:
            CLAW_moveToRest();
            break;
        case 1:
            atStandoff = false;
            atTriangle = false;
            CA.spinToPosition(CLAW_STACK_POSITION, degrees, false);
            break;
        case 2:
            if (beamClampOpen) {
                // Both move simultaneously
                fourbar.spinToPosition(FOUR_BAR_REST_POSITION, degrees, false);
                CA.spinToPosition(CLAW_BEAM_POSITION, degrees, false);
                int timer = 0;
                while (fabs(CA.position(degrees) - CLAW_BEAM_POSITION) > 15 && timer < 3000) { vex::wait(20, msec); timer += 20; }
                wait(25, msec);
                // Open both claws to release
                clawsOpen = true;
                RP.retract(rightClaw);
                RP.extend(leftClaw);
                wait(25, msec);
                // Reset beam clamp timer
                beamClampOpen = false;
                LP.retract(beamClamp);
                CLAW_moveToRest();
            } else {
                clawPosState = 1;
            }
            break;
    }
}

void CLAW_standoff() {
    atStandoff = true;
    CA.spinToPosition(CLAW_STANDOFF_POSITION, degrees, false);
}

void CLAW_moveToTriangle() {
    atTriangle   = true;
    clawPosState = 0;
    CA.spinToPosition(CLAW_TRIANGLE_POSITION, degrees, false);
}

void CLAW_toggle() {
    clawsOpen = !clawsOpen;
    if (clawsOpen) {
        RP.retract(rightClaw);
        RP.extend(leftClaw);
    } else {
        RP.extend(rightClaw);
        RP.retract(leftClaw);
    }
}

void CLAW_toggleLeft() {
    leftClawOpen = !leftClawOpen;
    if (leftClawOpen) {
        RP.retract(leftClaw);
    } else {
        RP.extend(leftClaw);
    }
}

// ===================================================
// FOUR BAR FUNCTIONS
// ===================================================
void FB_moveToRest() {
    LP.retract(aligner);
    fourbar.spinToPosition(FOUR_BAR_REST_POSITION, degrees, false);
}

void FB_toggle110Position() {
    fourBarUp = !fourBarUp;

    if (!fourBarUp) {
        FB_moveToRest();
    } else {
        fourbar.spinToPosition(FOUR_BAR_121_POSITION, degrees, false);
    }

    Brain.playSound(siren);
}

void FB_lowerManual() {
    fourBarUp = false;
    fourbar.setVelocity(50, percent);
    fourbar.spin(reverse);
}

void FB_stopManual() {
    fourbar.setVelocity(100, percent);
    fourbar.stop(hold);
}

void FB_toggleBeamClamp() {
    beamClampOpen = !beamClampOpen;
    if (beamClampOpen) {
        LP.extend(beamClamp);
    } else {
        LP.retract(beamClamp);
    }
}

void FB_moveUp() {
    fourbar.spinFor(forward, FOUR_BAR_BEAM_REST_POSITION, degrees, false);
}

// ===================================================
// MACROS
// ===================================================
void FB_91Macro() {
    fourbar.spinToPosition(FOUR_BAR_91_POSITION + 85, degrees, false);
    wait(0.5, sec);
    LP.extend(aligner);
    fourBarUp = true;
}