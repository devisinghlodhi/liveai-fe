# AI Visual Tutor: web app

**Ask anything, and an AI teacher explains it out loud while drawing it on a board.** Interrupt with a question at any time, get an answer in a side note, then carry on with the lesson.

**[Try it live](https://mylivetutor.vercel.app)** · [Backend repo](https://github.com/devisinghlodhi/liveai-be)

![A lesson: the teacher draws how a payment moves through the network](docs/classroom.jpg)

## What it does

- **Speaks and draws together.** Diagrams, charts, code, maths, comparisons and pictures appear as the teacher mentions them.
- **You can interrupt.** Ask by voice or by typing. The answer opens beside the lesson, then the lesson continues.
- **Quick checks.** Short questions during the lesson, with instant feedback.
- **Full courses.** Give it a bigger topic and it plans sections and classes, and tracks your progress.
- **Three teaching languages.** English, Hindi and Hinglish.
- **Works on phones.** An upright layout, and a full-screen board when the phone is turned sideways.
- **A library.** Lessons are saved, so you can replay them.

| Home | A question answered in a side note |
| --- | --- |
| ![Home page](docs/home.jpg) | ![Side note](docs/side-note.jpg) |

## How it works

1. The [API](https://github.com/devisinghlodhi/liveai-be) streams a lesson as small events: scenes, drawing steps, narration and questions.
2. The player speaks the narration and runs each drawing cue at the right word.
3. The board is rebuilt from the same events, so seeking and replaying show the exact same picture.

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS, Zustand, Motion, Rough.js and ELK (diagrams), KaTeX (maths), Shiki (code), and the browser's Web Speech API.

## Run it on your computer

The two repos share a small package (`@liveai/protocol`), so they are installed together from one parent folder. You need **Node 22.12+**, **pnpm** and git. This was tested with Node 26 and pnpm 12.

```bash
mkdir ai-visual-tutor && cd ai-visual-tutor
git clone https://github.com/devisinghlodhi/liveai-fe.git
git clone https://github.com/devisinghlodhi/liveai-be.git

cat > pnpm-workspace.yaml <<'YAML'
packages:
  - liveai-fe
  - liveai-be
  - liveai-be/vendor/*
allowBuilds:
  better-sqlite3: true
  prisma: true
  '@prisma/engines': true
YAML

pnpm install
cp liveai-be/.env.example liveai-be/.env

pnpm --filter liveai-be dev     # API on http://127.0.0.1:4000
pnpm --filter liveai-fe dev     # in a second terminal: web on http://127.0.0.1:3000
```

Open http://127.0.0.1:3000. To choose a teacher, open **Settings**: see [the backend README](https://github.com/devisinghlodhi/liveai-be#choose-a-teacher).

| Variable | What it is for |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | The API's address. Only needed when it isn't `http://localhost:4000`. It is built in, so changing it needs a new build. |

## Keyboard

| Key | Action |
| --- | --- |
| Space (hold) | Ask by voice |
| K | Play or pause |
| J / L | Previous or next step |
| + / − | Speed |
| C | Captions |
| M | Mute |
| Esc | Cancel the question |

## Folders

```
app/                pages: home, learn, library, courses, settings
components/stage/   the board and everything drawn on it
components/ui/      player controls, dock and phone layout
components/course/  course planning and progress
lib/player/         playback engine
lib/voice/          microphone and speech recognition
vendor/             built copies of the shared packages
```

## Checks

```bash
pnpm --filter liveai-fe test
pnpm --filter liveai-fe typecheck
pnpm --filter liveai-fe lint
```

## Deploy

It runs on Vercel. The steps for both repos are in the backend's [DEPLOY.md](https://github.com/devisinghlodhi/liveai-be/blob/main/DEPLOY.md).
