// Run with node --test test.mjs. All checks are offline.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('./', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const files = new Set(readdirSync(root, { recursive: true }).map(path => path.replaceAll('\\', '/')));
const pages = ['index.html', 'contact.html', 'socials.html'];
const html = Object.fromEntries(pages.map(page => [page, read(page)]));
const ids = new Map();

for (const page of pages) {
  const names = [...html[page].matchAll(/\sid=["']([^"']+)["']/gi)].map(match => match[1]);
  ids.set(page, new Set(names));
  test(page + ' has unique IDs, valid labels and alt attributes', () => {
    assert.equal(ids.get(page).size, names.length, 'Duplicate ID');
    for (const [, refs] of html[page].matchAll(/\s(?:aria-labelledby|aria-describedby|aria-controls|for)=["']([^"']+)["']/gi)) {
      for (const id of refs.split(/\s+/)) assert.ok(ids.get(page).has(id), 'Missing ID ' + id);
    }
    for (const [img] of html[page].matchAll(/<img\b[^>]*>/gi)) assert.match(img, /\salt=["']/i);
  });
}

function checkLink(source, href) {
  const target = new URL(href, new URL(source, root));
  const file = decodeURIComponent(target.pathname.slice(root.pathname.length));
  const message = source + ' links to ' + href;
  assert.ok(href && href !== '#' && target.href.startsWith(root.href) && files.has(file), message);
  if (target.hash) assert.ok(ids.get(file)?.has(decodeURIComponent(target.hash.slice(1))), message);
  if (file === 'contact.html' && target.searchParams.has('topic')) {
    const topic = target.searchParams.get('topic');
    assert.ok(html[file].includes('value="' + topic + '"'), message);
  }
}

test('Internal links, fragments, scripts, images and fonts resolve with exact case', () => {
  for (const page of pages) {
    for (const [, attr, href] of html[page].matchAll(/\s(href|src|data-src)=["']([^"']*)["']/gi)) {
      if (attr === 'href' && /^(https:|mailto:)/i.test(href)) continue;
      checkLink(page, href);
    }
  }
  for (const file of files) {
    if (!file.endsWith('.css')) continue;
    for (const [, url] of read(file).matchAll(/url\(\s*["']?([^"')\s]+)/gi)) checkLink(file, url);
  }
});

test('All 30 supplied photos are available as local WebP images', () => {
  for (const [group, count] of Object.entries({ par: 6, thornhill: 13, angus: 11 })) {
    assert.ok(html['index.html'].includes('data-gallery="' + group + '"'), group);
    for (let i = 1; i <= count; i++) {
      const path = 'assets/' + group + '-' + i + '.webp';
      assert.ok(files.has(path), path);
      assert.equal(readFileSync(new URL(path, root)).toString('ascii', 8, 12), 'WEBP', path);
    }
  }
});

test('Impact figures, venues, email addresses and social links match Project Par', () => {
  const home = html['index.html'].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  for (const fact of ['2026', '$3,000', '60+', '30+', 'Thornhill Community Centre', 'Angus Glen Community Centre']) {
    assert.ok(home.includes(fact), fact);
  }
  for (const address of ['scj.lim10@gmail.com', 'projectpar88@gmail.com']) {
    assert.ok(html['contact.html'].includes('mailto:' + address), address);
  }
  for (const profile of ['instagram.com/project.par', 'linkedin.com/company/project-par-npo', 'facebook.com/profile.php?id=61591475175412']) {
    assert.ok(html['socials.html'].includes(profile), profile);
  }
});

test('Team credits stay together on the homepage with a volunteer link and no portraits', () => {
  const team = html['index.html'].split('id="team"')[1].split('</section>')[0].replaceAll('&nbsp;', ' ');
  for (const [role, people] of [
    ['Project leads', ['Jessica Gu', 'Ronnie Song', 'Stella Lim']],
    ['Director of Media and Technology', ['Rory Guo']],
    ['2026 volunteers', ['Minnah Lim', 'Aiden Kwon', 'Edward Zheng', 'Cattleya Zhai', 'Liam Lai']],
    ['2026 coaches', ['Alexa Kim', 'Coach Sophia']]
  ]) {
    const group = team.split('<dt>' + role + '</dt>')[1].split('</dd>')[0];
    for (const person of people) assert.ok(group.includes(person), person);
  }
  assert.doesNotMatch(team, /<img\b/);
  assert.ok(team.includes('href="contact.html?topic=volunteer"'));
  assert.equal(Object.values(html).join('').replaceAll('&nbsp;', ' ').split('Rory Guo').length, 2);
});

test('Each centre links to its own map and enquiry, and support options open distinct drafts', () => {
  const home = html['index.html'];
  for (const [centre, street] of [['thornhill', '7755 Bayview Avenue'], ['angus', '3990 Major Mackenzie Drive East']]) {
    const card = home.split('id="' + centre + '">')[1].split('</article>')[0];
    const href = card.match(/href="(https:\/\/www\.google\.com\/maps\/search\/[^"]+)"/)[1];
    const map = new URL(href.replaceAll('&amp;', '&'));
    assert.ok(map.searchParams.get('query').includes(street));
    assert.ok(card.includes('href="contact.html?topic=' + centre + '"'));
  }
  const support = home.split('id="support-title"')[1].split('</section>')[0];
  for (const action of ['volunteer', 'donate']) {
    assert.ok(support.includes('href="contact.html?topic=' + action + '"'));
    assert.ok(html['contact.html'].includes('data-topic="' + action + '"'));
  }
});

test('No credential files, temporary document links or common tracking scripts', () => {
  for (const file of files) {
    assert.doesNotMatch(file, /(?:^|\/)(?:\.env\b|\.npmrc|credentials\.json|id_rsa)|\.(pem|p12|key)$/i);
    if (/\.(html|js|css|svg)$/.test(file)) {
      assert.doesNotMatch(read(file), /docs-images-rt|docs\.google\.com\/document|googletagmanager\.com|google-analytics\.com|fbevents\.js|-----BEGIN [A-Z ]*PRIVATE KEY-----/i, file);
    }
  }
});
