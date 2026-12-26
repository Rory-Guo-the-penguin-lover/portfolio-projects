# Project Par

A standalone site for families looking for free youth golf in Markham, Ontario. Visitors can compare the two centres, see the team and program photos, and ask about a session, volunteering or a donation.

## Run locally

Open `index.html` in a browser with the folder intact. No install or build step is required. To serve the site over HTTP, run the following from this directory and open [localhost on port 8000](http://localhost:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1
```

For static hosting, use this directory as the site root. Image, font and navigation paths also work in a subdirectory. Serve over HTTPS for clipboard access.

## How it works

- `index.html` contains the impact figures, mission, team and centre information. `site.js` handles the mobile menu, section highlighting and three manual slides.
- `socials.html` links to [Instagram](https://www.instagram.com/project.par/), [Facebook](https://www.facebook.com/profile.php?id=61591475175412) and [LinkedIn](https://www.linkedin.com/company/project-par-npo). The footer repeats these links.
- `gallery.js` contains the photo descriptions. With a gallery open, use the arrows, swipe or press Escape to close. To add a photo, follow the numbered file convention, append the matching description and update the displayed counts in both HTML files.
- `contact.html` lists both contacts. `contact.js` prepares an editable email with a subject and recipient for the selected topic. The homepage links directly to volunteer and donation drafts. For messages over 800 characters, visitors can copy the entire text into their email app. The site stores no messages and takes no payments. The team handles dates, availability and donation arrangements over email.
- The 30 team and program photos are local WebP versions of the supplied images. The golf course cover is an AI-generated illustration of the sport. The flag mark is a new vector adaptation of Project Par’s existing motif. The locally hosted DM Sans and Newsreader licenses are in `fonts/`.

## Checks

With Node.js 20 or newer, run the offline tests from this directory.

```sh
node --check site.js
node --check gallery.js
node --check contact.js
node --test test.mjs
```

For a browser check, choose **Explore programs**, open a photo gallery, close it, and select **Ask about Thornhill**. Check the chosen topic and recipient. A blank message must trigger an error. Try **Copy message** and **Open email app** with sample text and discard the draft.

## Content references

Project Par supplied its current mission, 2026 totals, program descriptions and contact addresses. The [City of Markham](https://www.markham.ca/about-city-markham/news/news-releases/city-markham-welcomes-22-new-electric-vehicle-charging-stations) lists the centre addresses.

The [team section](index.html#team) credits the three project leads and the volunteers and coaches named in [coverage of the 2026 celebration](https://www.52hrtt.com/th/n/w/info/D1782885237457). The [Angus Glen announcement](https://www.instagram.com/project.par/p/DWfOnXsDotW/) gives Alexa Kim’s full name. The 2026 credits acknowledge that season’s contributors. They do not establish the full current roster.
