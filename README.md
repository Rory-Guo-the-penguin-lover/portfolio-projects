# Portfolio projects

- [Project Par](project-par/index.html) helps Markham families find free weekly youth golf programs, browse photos and contact the team.
- [Boredom Buster](boredom-buster.html) picks activities by time and category. Saved ideas persist in the browser.
- [Court Crusher](court-crusher.html) is an interactive weekly workout planner with a [printable view](court-crusher-printable.html).
- [Sleepy Sloth](sleepy-sloth.html) is a fictional student entrepreneurship landing page.
- [Duck Field](duck-field.html) runs a duck pond simulation. The demo shares state across tabs in the same browser profile. Use teams `101A`–`106A` for Elementary or `201A`–`206A` for Middle School.
- [VEX robotics source](vex-robotics/) includes two VEX IQ programs for driver control and autonomous routines plus a VEX V5 drivetrain project. Open each project through the VEX extension in VS Code. The IQ projects use an IQ (2nd generation) SDK.
- [Elevator Bot](vex-robotics/elevator-bot/elevator-bot.ldr) is an editable LDraw assembly. Use an LDraw-compatible editor with the VEX parts library.

## Run the web projects

Download or clone the repository, then run `python -m http.server 8000` from its root and open `http://localhost:8000`. You can also open the standalone HTML pages directly. Duck Field uses JavaScript modules and needs the HTTP server.

Duck Field defaults to a local demo without a cloud database. The optional Firebase adapter can be configured in `duck-field-firebase-config.js` for a project you control. Configure access rules for that project before connecting it.
