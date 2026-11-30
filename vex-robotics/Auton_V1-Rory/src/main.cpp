/*----------------------------------------------------------------------------*/
/*                                                                            */
/*    Module:       main.cpp                                                  */
/*    Author:       Rory                                                      */
/*    Created:      1/2/2026, 9:51:55 PM                                      */
/*    Description:  IQ2 project                                               */
/*                                                                            */
/*----------------------------------------------------------------------------*/
#include "vex.h"

using namespace vex;

// A global instance of vex::brain used for printing to the IQ2 brain screen

// ===================================================
// HARDWARE DEFINITIONS
// ===================================================
vex::brain Brain;
inertial brainInertial = inertial();
controller Controller = controller();

// Drivetrain
motor drivetrainLeft = motor(PORT5, false);
motor drivetrainRight = motor(PORT11, true);
smartdrive Drivetrain = smartdrive(drivetrainLeft, drivetrainRight, brainInertial, 200);

// Claw motors
motor leftMotor = motor(PORT9, false);
motor rightMotor = motor(PORT3, true);
motor_group clawTwoBar = motor_group(leftMotor, rightMotor);

// Four bar motors
motor leftFourbar = motor(PORT4, false);
motor rightFourbar = motor(PORT10, true);
motor_group fourbar = motor_group(leftFourbar, rightFourbar);

// Pneumatics
pneumatic LPneumatic = pneumatic(PORT8, false);
pneumatic RPneumatic = pneumatic(PORT2, true);

// sensors
touchled LED = touchled(PORT1);
distance Distance = distance(PORT7);

// ===================================================
// CONSTANTS
// ===================================================
// EXTRA VARIABLES
const float TILES_IN_MM = 304.8;
const int WHEEL_CIRCUMFERENCE = 200;
const float GEAR_RATIO = 1.5;

// Claw positions
const int CLAW_REST_POSITION = 10;
const int CLAW_STACK_POSITION = 250;
const int CLAW_BEAM_POSITION = 760;
const int CLAW_PIN_110_POSITION = 225;
const int CLAW_TRIANGLE_POSITION = 130;
const int CLAW_STANDOFF_POSITION = 325;

// Four bar positions
const int FOUR_BAR_REST_POSITION = -10;
const int FOUR_BAR_TRIANGLE_POSITION = 250;
const int FOUR_BAR_91_POSITION = 375;
const int FOUR_BAR_110_POSITION = 660;
const int FOUR_BAR_BEAM_REST_POSITION = 185;

// Proportional Derivitave Controller variables
float leftDeg = 0;
float rightDeg = 0;

struct PDconfig
{
    float kP;
    float kD;
    float offsetD;
};

PDconfig configs[9];

// ===================================================
// FUNCTION DECLARATIONS
// ===================================================
// Setup and calibration
void calibrateInertial();
void prefunction();

// Claw functions
void CLAW_spinToStackPosition(bool waitForCompletion);
void CLAW_spinToBeamPosition(bool waitForCompletion);
void CLAW_spinToRestPosition(bool waitForCompletion);
void CLAW_leftOpen();
void CLAW_leftClose();
void CLAW_RightOpen();
void CLAW_RightClose();

// Four bar functions
void FB_spinTo110Position(bool waitForCompletion);
void FB_spinToRestPosition(bool waitForCompletion);
void FB_91Macro();
void FB_Open();
void FB_Close();

// Background tasks
void checkBattery();
void checkPositions();
void debug();

// Autonomous functions
void autonRoute();
void waitTillLED();

// Proportional Derivitave Controller 
void PD_Control(int targetDistance, float targetRotation, float velocity, float kP, float kD, float offsetD, bool useDecel, float decelMinVelocity, float timeout);
void PD_Turn(float targetRotation, float velocity, float kP, float kD, float offsetRotation, float timeout);
void PDConfig();

// Driving & turning
void driveTo(float dist, float rot, int velocity, bool decel = true, float timeout = 0.5);
void turnTo(float heading, int timeout = 1000, int velocity = 50);

// Autonomous Helper Functions
void stack();
void stacknGrab(bool left, bool right);
void grabBeam(bool open);
void toggleClaw(bool left, bool right, bool open);
void scoreOnStandoff();
void stacksOnBeam();
void stacksOnBeamAndStandoff();
//void pulseBeam();

// ===================================================
// START
// ===================================================
int main() {
	LED.setBlink(color::blue_violet);

    calibrateInertial();
    prefunction();

    // thread debugging = thread(debug);
    
    // Initialize mechanisms (use coast for no power draw)
    FB_Open();
    CLAW_leftOpen();
    CLAW_RightOpen();

    // Run autonomous
    autonRoute();
}

// ===================================================
// AUTON 
// ===================================================
void autonRoute() {
    // STARTING ACTIONS
   clawTwoBar.spinToPosition(20, degrees, true); 

    // AUTON START
    waitTillLED();
    
    /*// ==== SECTION 1: 110 points ====
    // double pin
    driveTo(3.735, 0, 70);
    CLAW_spinToRestPosition(false);
    toggleClaw(true, false, false);
    turnTo(90);
    // align double pin
    driveTo(1.6, 90, 70);
    toggleClaw(false, true, false);
    stack();
    driveTo(2.3, 99, 60);
    // stack for double stacks
    stacknGrab(true, true);
    toggleClaw(true, true, false);
    // stacks on beam & standoff
    driveTo(-0.76, 90, 60);
    turnTo(180);
    driveTo(-0.65, 180, 60, true, 0.5);
    stacksOnBeamAndStandoff();
    
    // place beam on standoff
    turnTo(2.5, 1000, 30);
    scoreOnStandoff(); 

    // ==== SECTION 2: 91 points ====
    // Reset
    turnTo(0, 0.5);
    driveTo(1.34, 0, 70); 
    FB_spinToRestPosition(true); 

    // first 2 pins
    turnTo(90);
    driveTo(1.72, 90, 70);
    driveTo(1.72, 120, 70);
    toggleClaw(true, true, false);
    wait(25, msec);
    CLAW_spinToStackPosition(false);
    driveTo(-0.5, 120, 70);
    turnTo(180, 0.5);
    // stack for 2 stack
    driveTo(2.25, -166, 70);
    stacknGrab(true, true);
    toggleClaw(true, true, false);
    // grab beam
    driveTo(-0.25, 180, 70);
    turnTo(-90, 0.5, 10);
    driveTo(-0.6, -90, 70, true, 0.25);
    grabBeam(false);
    pulseBeam();
    // stacks on beam
    stacksOnBeam();
    wait(10, msec);
    fourbar.spinToPosition(50, degrees, false);
    // 2 stack
    driveTo(1.4, -90, 70);
    driveTo(-0.7, -90, 70);
    turnTo(180);
    driveTo(1, 180, 180);
    toggleClaw(true, true, false);
    CLAW_spinToStackPosition(true);
    driveTo(0.9, 180, 70);
    stacknGrab(true, false);
    // 91 stack
    driveTo(-0.6, 180, 70);
    turnTo(-7);
    wait(100, msec);
    FB_91Macro();
    
    fourbar.spinToPosition(FOUR_BAR_91_POSITION-20, degrees, true);
    grabBeam(true);

    driveTo(1, -20, 70);
    // DONE?*/
}
// ===================================================
// AUTON HELPER FUNCTIONS
// ===================================================
void waitTillLED() {
    LED.setColor(color::red);
    while (!LED.pressing()) {
        vex::wait(10, msec);
    }
    LED.setColor(color::green);
}

void stack() {
    CLAW_spinToStackPosition(true);
}

void grabBeam(bool open) {
    if (open) {
        FB_Open();
    } else {
        FB_Close();
    }
}
/* void pulseBeam() {
    driveTo(0.3, brainInertial.rotation(degrees), 70, false);
    grabBeam(true);
    driveTo(-0.3, brainInertial.rotation(degrees), 70, false);
    grabBeam(false);
}*/

void scoreOnStandoff() {
    wait(0.5, sec);
    driveTo(-1.6, brainInertial.rotation(degrees), 60, true, 0.25);
    wait(15, msec);
    fourbar.spinToPosition(FOUR_BAR_110_POSITION - 25, degrees, false);
    wait(50, msec);
    grabBeam(true);
    fourbar.spinToPosition(FOUR_BAR_110_POSITION - 30, degrees, false);
}

void stacksOnBeam() {
    grabBeam(false);
    wait(25, msec);
    driveTo(0.15, brainInertial.rotation(degrees), 40, false);

    CLAW_spinToBeamPosition(true);
    wait(150, msec);
    toggleClaw(true, true, true);
    wait(50, msec);
    CLAW_spinToRestPosition(false);
    wait(150, msec);
    toggleClaw(true, true, false);
    wait(1000, msec);
    toggleClaw(true, true, true);
    wait(50, msec);
    fourbar.spinToPosition(FOUR_BAR_BEAM_REST_POSITION, degrees, false);
}

void stacksOnBeamAndStandoff() {
    grabBeam(false);
    wait(25, msec);
    clawTwoBar.spinToPosition(100, degrees, false);
    driveTo(1.1, brainInertial.rotation(degrees), 80, false);

    CLAW_spinToBeamPosition(true);
    wait(125, msec);
    toggleClaw(true, true, true);
    wait(50, msec);
    CLAW_spinToRestPosition(false);
    wait(200, msec);
    toggleClaw(true, true, false);
    wait(1000, msec);
    toggleClaw(true, true, true);
    wait(25, msec);
    fourbar.spinToPosition(FOUR_BAR_BEAM_REST_POSITION, degrees, false);

    wait(20, msec);
    
    FB_spinTo110Position(false);
    // place pin on standoff
    turnTo(169.5);
    driveTo(0.6, brainInertial.rotation(degrees), 70, true, 0.15);
    wait(10, msec);
    driveTo(-0.4, 162, 70);
}

void stacknGrab(bool left, bool right) {
    CLAW_spinToRestPosition(false);
    wait(500, msec);
    toggleClaw(left, right, true);
    wait(200, msec);
}

void toggleClaw(bool left, bool right, bool open) {
    if (open) {
        if (left) {CLAW_leftOpen();}
        if (right) {CLAW_RightOpen();}
    } else {
        if (left) {CLAW_leftClose();}
        if (right) {CLAW_RightClose();}
    }
}

// ===================================================
// DRIVING & TURNING
// ===================================================
void driveTo(float dist, float rot, int velocity, bool decel, float timeout) {
    float kp = configs[velocity/10].kP;
    float kd = configs[velocity/10].kD;
    float offsetD = configs[velocity/10].offsetD;

    PD_Control(dist * TILES_IN_MM, rot, velocity, kp, kd, offsetD, decel, 25, timeout);
}
void turnTo(float heading, int timeout, int velocity) {
    PD_Turn(heading, velocity, 1.1, 0.1, 0, timeout);
}

// ===================================================
// PROPORTIONAL DERIVITIVE CONTROL
// ===================================================
void PDConfig() {
    configs[4] = {0.5, 0, 5};
    configs[5] = {0.6, 0.01, 14};
    configs[6] = {0.7, 0.01, 16};
    configs[7] = {0.7, 0.01, 20};
    configs[8] = {0.7, 0.05, 50};
}

float degToMM(float leftDeg, float rightDeg) {
    float averageDeg = (leftDeg + rightDeg)/2;
    float degreesTurned = (averageDeg*GEAR_RATIO)/360;
    float distance = degreesTurned * WHEEL_CIRCUMFERENCE;
    return distance;
}   

void PD_Turn(float targetRotation, float velocity, float kP, float kD, float offsetRotation, float timeout) {
    float rotation, error, corr, derivative;

    float lastError = 0;
    float lastTime = Brain.Timer.value();
    
    float absOffsetRotation = fabs(offsetRotation);

    float currentVelocity = velocity;  // Track current velocity for deceleration
    
    // Tolerance and settling variables
    const float TOLERANCE = 0.9;  // Degrees of acceptable error
    int settledCount = 0;
    const int SETTLED_THRESHOLD = 7;  // Stay settled for 3 loops
    
    // Acceleration ramping variables
    const float RAMP_DISTANCE = 15.0;  // Degrees to ramp up speed
    
    // Stall detection variables
    float lastRotation = brainInertial.rotation(degrees);
    float lastRotationCheckTime = Brain.Timer.value();
    float stuckStartTime = -1;  // -1 means not stuck yet
    const float CHECK_INTERVAL = 0.2;  // Check every 0.2 seconds
    const float MIN_MOVEMENT = 2;      // Minimum movement in degrees to consider "moving"

    while (true) {
        // Get current rotation
        rotation = brainInertial.rotation(degrees);
        
        float currentRotation = fabs(rotation);
        
        // Stall detection: Check if robot hasn't rotated significantly
        float currentCheckTime = Brain.Timer.value();
        if (currentCheckTime - lastRotationCheckTime >= CHECK_INTERVAL) {
            float rotationMoved = fabs(rotation - lastRotation);
            
            if (rotationMoved < MIN_MOVEMENT) {
                // Robot isn't moving much
                if (stuckStartTime < 0) {
                    // Just got stuck - start the timer
                    stuckStartTime = Brain.Timer.value();
                } else {
                    // Already stuck - check if timeout exceeded
                    float stuckDuration = (Brain.Timer.value() - stuckStartTime) * 1000;  // Convert to milliseconds
                    
                    if (stuckDuration >= timeout) {
                        // Been stuck too long - break and continue
                        Brain.Screen.clearScreen();
                        Brain.Screen.setCursor(1, 1);
                        Brain.Screen.print("TURN STALLED!");
                        Brain.playSound(siren2);
                        break;  // Exit the loop
                    }
                }
            } else {
                // Robot is moving - reset stuck timer
                stuckStartTime = -1;
            }
            
            // Update stall detection tracking
            lastRotation = rotation;
            lastRotationCheckTime = currentCheckTime;
        }
        
        // Acceleration ramping: Start slow for first few degrees
        if (currentRotation < RAMP_DISTANCE) {
            float rampFactor = currentRotation / RAMP_DISTANCE;
            currentVelocity = velocity * rampFactor;
            if (currentVelocity < 15) currentVelocity = 15;  // Minimum velocity
        }
        // Deceleration: Slow down when reaching 2/3 of target rotation
        else if (currentRotation >= (fabs(targetRotation) - absOffsetRotation) * (2.0 / 3.0)) {
            currentVelocity = velocity - 20;
            if (currentVelocity < 15) currentVelocity = 15;  // Minimum velocity
        } 
        // Normal speed in the middle
        else {
            currentVelocity = velocity;
        }

        // Time tracking for derivative function
        float currentTime = Brain.Timer.value();
        float deltaTime = currentTime - lastTime;

        // Calculate rotation error
        error = targetRotation - rotation;
        
        // Normalize error to [-180, 180]
        while (error > 180) error -= 360;
        while (error < -180) error += 360;
        if (fabs(error) < 0.6) {error = 0;}
        
        // Velocity limiting based on error size to prevent overshooting
        if (fabs(error) > 30) {
            float errorFactor = 30.0 / fabs(error);  // Scale down for large errors
            currentVelocity = currentVelocity * (0.7 + 0.3 * errorFactor);
            if (currentVelocity < 15) currentVelocity = 15;
        }
        
        // Check if we've reached target with tolerance
        if (fabs(error) < TOLERANCE) {
            settledCount++;
            if (settledCount >= SETTLED_THRESHOLD) {
                break;  // Exit the loop - target reached and settled
            }
        } else {
            settledCount = 0;  // Reset if we move away from target
        }

        // Calculate derivative value based on error
        if (deltaTime > 0.001) {
            derivative = (error - lastError) / deltaTime;
        } else {
            derivative = 0;
        }

        // PD Control
        float pValue = kP * error;
        float dValue = kD * derivative;
        corr = pValue + dValue;

        // Limit overshooting
        if (corr > 65) corr = 65;
        if (corr < -65) corr = -65;

        // Apply correction to create differential turning
        // Positive corr = turn right (left faster, right slower)
        // Negative corr = turn left (left slower, right faster)
        float leftVelocity = corr;
        float rightVelocity = -corr;

        drivetrainLeft.setVelocity(leftVelocity, percent);
        drivetrainRight.setVelocity(rightVelocity, percent);

        drivetrainLeft.spin(forward);
        drivetrainRight.spin(forward);

        // Update error and time
        lastError = error;
        lastTime = currentTime;

        vex::wait(20, msec);
    }

    drivetrainLeft.stop(brake);
    drivetrainRight.stop(brake);

    Brain.playSound(powerDown);
    vex::wait(25, msec);
}

void PD_Control(int targetDistance, float targetRotation, float velocity, float kP, float kD, float offsetD, bool useDecel, float decelMinVelocity, float timeout) {
    float rotation, error, corr, derivative;

    float lastError = 0;
    float lastTime = Brain.Timer.value();
    
    // Determine direction based on targetDistance sign
    bool isDriveForward = targetDistance >= 0;
    float absTargetDistance = fabs(targetDistance);
    float absOffsetD = fabs(offsetD);
    
    drivetrainLeft.resetPosition();
    drivetrainRight.resetPosition();

    leftDeg = drivetrainLeft.position(degrees);
    rightDeg = drivetrainRight.position(degrees);

    float currentVelocity = velocity;  // Track current velocity for deceleration
    
    // Deceleration curve parameters
    const float DECEL_START_RATIO = 0.5;  // Start slowing at 50% of distance
    
    // Stall detection variables
    float lastDistance = 0;
    float lastCheckTime = Brain.Timer.value();
    float stuckStartTime = -1;  // -1 means not stuck yet
    const float CHECK_INTERVAL = 0.2;  // Check every 200ms
    const float MIN_MOVEMENT = 10;  // Minimum movement in mm to consider "moving"

    while (fabs(degToMM(leftDeg, rightDeg)) < absTargetDistance - absOffsetD) {
        // Update drivetrain motor positions
        leftDeg = drivetrainLeft.position(degrees);
        rightDeg = drivetrainRight.position(degrees);

        float currentDistance = fabs(degToMM(leftDeg, rightDeg));
        
        // Only check for stuck every CHECK_INTERVAL ms
        float currentCheckTime = Brain.Timer.value();
        if (currentCheckTime - lastCheckTime >= CHECK_INTERVAL) {
            // Check if robot is making progress
            float distanceMoved = fabs(currentDistance - lastDistance);
            
            if (distanceMoved < MIN_MOVEMENT) {
                // Robot isn't moving much
                if (stuckStartTime < 0) {
                    // Just got stuck - start the timer
                    stuckStartTime = Brain.Timer.value();
                    Brain.playSound(alarm);
                } else {
                    // Already stuck - check if timeout exceeded
                    float stuckDuration = Brain.Timer.value() - stuckStartTime;
                    if (stuckDuration >= timeout) {
                        // Been stuck too long - give up
                        Brain.Screen.clearScreen();
                        Brain.Screen.setCursor(1, 1);
                        Brain.Screen.print("STUCK TIMEOUT!");
                        Brain.playSound(siren2);
                        break;
                    }
                }
            } else {
                // Robot is moving - reset stuck timer
                stuckStartTime = -1;
                Brain.playSound(alarm2);
            }
            
            // Update last distance and time for next check
            lastDistance = currentDistance;
            lastCheckTime = currentCheckTime;
        }
        
        // Smooth deceleration curve: Gradually slow down as approaching target
        if (useDecel) {
            float distanceRemaining = (absTargetDistance - absOffsetD) - currentDistance;
            float decelStartDistance = (absTargetDistance - absOffsetD) * DECEL_START_RATIO;
            
            if (distanceRemaining < decelStartDistance) {
                // Calculate velocity based on remaining distance (linear ramp down)
                float decelRatio = distanceRemaining / decelStartDistance;
                currentVelocity = decelMinVelocity + (velocity - decelMinVelocity) * decelRatio;
                
                // Ensure minimum velocity
                if (currentVelocity < decelMinVelocity) currentVelocity = decelMinVelocity;
            } else {
                // Full speed when far from target
                currentVelocity = velocity;
            }
        } else {
            // No deceleration - maintain constant velocity
            currentVelocity = velocity;
        }

        // Time tracking for derivative function
        float currentTime = Brain.Timer.value();
        float deltaTime = currentTime - lastTime;

        // Get rotation
        rotation = brainInertial.rotation(degrees);
        // Calculate rotation error
        error = targetRotation - rotation;
        
        while (error > 180) error -= 360;
        while (error < -180) error += 360;
        if (fabs(error) < 0.6) {error = 0;}

        // Calculate derivative value based on error
        if (deltaTime > 0.001) {
            derivative = (error - lastError) / deltaTime;
        } else {
            derivative = 0;
        }

        // PD Control
        float pValue = kP * error;
        float dValue = kD * derivative;
        corr = pValue + dValue;

        // Limit overshooting
        if (corr > 65) corr = 65;
        if (corr < -65) corr = -65;

        // Set velocities (apply direction multiplier for backward driving)
        float directionMultiplier = isDriveForward ? 1.0 : -1.0;
        float leftVelocity = (currentVelocity * directionMultiplier) + corr;
        float rightVelocity = (currentVelocity * directionMultiplier) - corr;

        drivetrainLeft.setVelocity(leftVelocity, percent);
        drivetrainRight.setVelocity(rightVelocity, percent);

        drivetrainLeft.spin(forward);
        drivetrainRight.spin(forward);

        // Update error and time
        lastError = error;
        lastTime = currentTime;

        vex::wait(20, msec);
    }

    drivetrainLeft.stop(brake);
    drivetrainRight.stop(brake);

    Brain.playSound(powerDown);
    vex::wait(20, msec);
}

// ===================================================
// SETUP AND INITIALIZATION
// ===================================================
void calibrateInertial() {
    Brain.Screen.clearScreen();
    Brain.Screen.setCursor(1, 1);
    Brain.Screen.print("Calibrating...");
    brainInertial.calibrate();
    
    while (brainInertial.isCalibrating()) {
        this_thread::sleep_for(10);
    }
    
    Brain.Screen.clearScreen();
    Brain.Screen.setCursor(1, 1);
    Brain.Screen.print("Complete!");
    vex::wait(500, msec);
    Brain.playSound(siren);
    this_thread::sleep_for(500);
}

void prefunction() {
    // Configure four bar with power-saving settings
    fourbar.setVelocity(500, percent);
    fourbar.setMaxTorque(100, percent);
    fourbar.setStopping(hold);  // Default to coast to save power
    fourbar.setTimeout(2, seconds);  // Prevent stalling
    
    // Configure claw with power-saving settings
    clawTwoBar.setVelocity(500, percent);
    clawTwoBar.setMaxTorque(100, percent);
    clawTwoBar.setStopping(hold);  // Default to coast to save power
    clawTwoBar.setTimeout(2, seconds);  // Prevent stalling

    drivetrainLeft.setMaxTorque(100, percent);
    drivetrainRight.setMaxTorque(100, percent);

    Drivetrain.setTimeout(1, seconds);
    
   // Zero four bar
    fourbar.spin(reverse);
    clawTwoBar.spin(reverse);
    vex::wait(2, sec);
    fourbar.stop(hold);  // Hold after zeroing
    fourbar.resetPosition();
    clawTwoBar.stop(hold);
    clawTwoBar.resetPosition();

    RPneumatic.pumpOn();

    PDConfig();
}

// ===================================================
// DEBUGGING
// ===================================================
void debug() {
    printf("RESET DEBUG");

    printf("STARTING LOOP");
    while (true) {
        Brain.Screen.clearScreen();
        Brain.Screen.setCursor(1, 1);

        Brain.Screen.print("Rotation: %.2f", brainInertial.rotation(degrees));
        Brain.Screen.newLine();
        Brain.Screen.print("Dist: %.2f", Distance.objectDistance(vex::mm));

        vex::wait(25, msec);
    }
    
}

// ===================================================
// CLAW CONTROLS
// ===================================================
void CLAW_spinToStackPosition(bool waitForCompletion) {
    clawTwoBar.setStopping(hold);  // Need hold during movement
    clawTwoBar.spinToPosition(CLAW_STACK_POSITION, degrees, waitForCompletion);
    wait(25, msec);
}

void CLAW_spinToBeamPosition(bool waitForCompletion) {
    clawTwoBar.setStopping(hold);  // Need hold during movement
    fourbar.spinToPosition(FOUR_BAR_REST_POSITION, degrees, false);
    clawTwoBar.spinToPosition(CLAW_BEAM_POSITION, degrees, waitForCompletion);
    wait(25, msec);
}

void CLAW_spinToRestPosition(bool waitForCompletion) {
    clawTwoBar.setStopping(hold);  // Need hold during movement
    fourbar.spinToPosition(FOUR_BAR_REST_POSITION, degrees, waitForCompletion);
    wait(100, msec);
    clawTwoBar.spinToPosition(CLAW_REST_POSITION, degrees, waitForCompletion);
    wait(25, msec);
}

void CLAW_leftClose() {
    LPneumatic.retract(cylinder1);
    vex::wait(20, msec);
}

void CLAW_leftOpen() {
    LPneumatic.extend(cylinder1);
    vex::wait(20, msec);
}

void CLAW_RightOpen() {
    RPneumatic.retract(cylinder1);
    vex::wait(20, msec);
}

void CLAW_RightClose() {
    RPneumatic.extend(cylinder1);
    vex::wait(20, msec);
}

// ===================================================
// FOUR BAR CONTROLS
// ===================================================
void FB_spinTo110Position(bool waitForCompletion) {
    fourbar.setStopping(hold);  // Need hold during movement
    clawTwoBar.spinToPosition(CLAW_TRIANGLE_POSITION, degrees, false);
    wait(50, msec);
    fourbar.spinToPosition(FOUR_BAR_110_POSITION, degrees, false);
}

void FB_spinToRestPosition(bool waitForCompletion) {
    fourbar.setStopping(hold);  // Need hold during movement
    fourbar.spinToPosition(FOUR_BAR_REST_POSITION, degrees, false);
    wait(100, msec);
    clawTwoBar.spinToPosition(CLAW_REST_POSITION, degrees, false);
}

void FB_91Macro() {
    
     clawTwoBar.spinToPosition(CLAW_TRIANGLE_POSITION, degrees, false);
    wait(10, msec);
    fourbar.spinToPosition(FOUR_BAR_91_POSITION+95, degrees, true);

    if (Distance.objectDistance(mm) < 602) {
        fourbar.setVelocity(20, percent);

        Drivetrain.stop();
        Drivetrain.setDriveVelocity(40, percent);

        Drivetrain.drive(reverse);
        while (Distance.objectDistance(mm) > 16) {wait(10, msec);}
        Drivetrain.setDriveVelocity(20, percent);
        wait(100, msec);
        Drivetrain.drive(forward);
        while (Distance.objectDistance(mm) < 95) {wait(10, msec);}
        Drivetrain.stop();
        fourbar.setVelocity(100, percent);
    }
}

void FB_Close() {
    LPneumatic.retract(cylinder2);
    vex::wait(20, msec);
}

void FB_Open() {
    LPneumatic.extend(cylinder2);
    vex::wait(20, msec);
}