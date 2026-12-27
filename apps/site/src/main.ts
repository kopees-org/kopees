import { STAGE_APPS, type StageApp } from './apps';
import { SITE_SDKS, type SiteSdk } from './sdks';

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const stage = find('#stage');
const live = find('#live');
const still = find<HTMLImageElement>('#live img');
const play = find<HTMLButtonElement>('#play');
const around = [...document.querySelectorAll<HTMLImageElement>('.phones > img')];

let current = STAGE_APPS[0]!;
const src = (app: StageApp, screen: string) => `/screens/${app.key}-${screen}.webp`;

function stop(): void {
  live.querySelector('iframe')?.remove();
  live.classList.remove('playing');
  play.textContent = 'Tap through it';
}

/** Loads the real flow only when someone asks for it: it's far heavier than the page. */
function start(): void {
  stop();
  const frame = document.createElement('iframe');
  frame.title = `${current.name} onboarding, playable`;
  frame.src = `/play.html?app=${current.key}`;
  frame.onload = () => live.classList.add('playing');
  live.append(frame);
  play.textContent = 'Start again';
}

function choose(app: StageApp): void {
  current = app;
  stop();
  stage.style.setProperty('--stage', app.color);
  stage.style.setProperty('--on-stage', app.ink);
  still.src = src(app, 'welcome');
  still.alt = `The first onboarding screen of ${app.name}`;
  around.forEach((img, i) => (img.src = src(app, app.around[i]!)));
  for (const button of document.querySelectorAll<HTMLButtonElement>('#apps button')) {
    button.setAttribute('aria-pressed', String(button.dataset.app === app.key));
  }
}

for (const app of STAGE_APPS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.app = app.key;
  button.textContent = app.kind;
  button.setAttribute('aria-pressed', String(app === current));
  button.addEventListener('click', () => choose(app));
  find('#apps').append(button);
}
play.addEventListener('click', start);

const share = find<HTMLInputElement>('#share');
const people = find('#people');
people.append(...Array.from({ length: 100 }, () => document.createElement('i')));
function split(): void {
  const b = Number(share.value);
  const a = 100 - b;
  find('#share-a').textContent = `${a}%`;
  find('#share-b').textContent = `${b}%`;
  share.setAttribute('aria-valuetext', `${a}% see flow A, ${b}% see flow B`);
  [...people.children].forEach((dot, i) => dot.classList.toggle('b', i >= a));
}
share.addEventListener('input', split);
split();

const picker = find('#sdks');
function show(sdk: SiteSdk): void {
  find('#sdk-where').textContent = sdk.installLabel;
  find('#sdk-install').textContent = sdk.install;
  find('#sdk-code').textContent = sdk.code;
  find<HTMLAnchorElement>('#sdk-guide').href = sdk.guide;
  for (const button of picker.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.sdk === sdk.key));
  }
}
for (const sdk of SITE_SDKS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.sdk = sdk.key;
  const logo = new Image(20, 20);
  logo.src = `/platforms/${sdk.logo}.svg`;
  logo.alt = '';
  button.append(logo, sdk.name);
  button.addEventListener('click', () => show(sdk));
  picker.append(button);
}
show(SITE_SDKS[0]!);

// The step in the middle of the window decides what the phone shows.
const shots = [...document.querySelectorAll('.stack img')];
function step(index: number): void {
  shots.forEach((shot, i) => shot.classList.toggle('on', i === index));
  find('#how-version').textContent = `Version ${index + 1}`;
}
const steps = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) step(Number((target as HTMLElement).dataset.step));
  },
  { rootMargin: '-50% 0px -50% 0px' },
);
document.querySelectorAll('.how-steps li').forEach((li) => steps.observe(li));
step(0);

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) void import('./motion.js').then(({ move }) => move());
