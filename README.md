[![Motion Design. Direct, animate, and render frame-perfect motion with your coding agent.](docs/assets/share.jpg)](https://gvastethecreator.github.io/motion-design-skill/)

# Motion Design

An agent skill for directing video, choreographing interfaces and presenting ideas in motion. It includes a starter composition, a frame-by-frame HTML renderer, motion analysis, audio finishing and checks for exported media.

[Watch the reel](https://gvastethecreator.github.io/motion-design-skill/) · [Explore the studies](https://gvastethecreator.github.io/motion-design-skill/#showcase) · [Compare easing curves](https://gvastethecreator.github.io/motion-design-skill/#playground)

## Quick start

Run the [Skills CLI](https://github.com/vercel-labs/skills) in your project and select your agent.

```sh
npx skills add gvastethecreator/motion-design-skill
```

For a manual installation, copy the entire [motion-design folder](SKILLS/motion-design) to your agent's skills directory. The skill works with an existing timeline or with the included HTML starter. Pick a brief to try.

**Product film**

> Use motion-design to make an eight-second launch clip from these four images. Keep the same feature centered through the transitions. Show the beat sheet and two styleframes, then render a 1080p MP4 at 60 fps.

**Interface**

> Use motion-design to animate my detail panel. Keep the selected row visible, handle a reversal halfway through, and verify the reduced-motion version with keyboard navigation.

**Critique**

> Review this clip at normal speed. Mark the exact frames where the text moves too fast or a transition loses its subject. Give one timing fix per issue and leave the source unchanged.

## Try the renderer

Use Node.js 22+, npm, a Chromium browser, Python 3, FFmpeg and ffprobe. The starter installs GSAP in the composition directory. The renderer itself uses Node built-ins. After cloning the repository, run these commands from its root in a fresh workspace.

```sh
node -e "require('node:fs').cpSync('SKILLS/motion-design/assets/starter','my-film',{recursive:true,force:false,errorOnExist:true})"
npm install --prefix my-film
node SKILLS/motion-design/scripts/render.mjs my-film/index.html --serve
```

Open the printed address. Space pauses the timeline, arrows step through frames and Shift moves ten frames at once. Stop the preview with Ctrl+C before continuing. Edit `my-film/scene.js` and the paired HTML and CSS.

```sh
node SKILLS/motion-design/scripts/render.mjs my-film/index.html --analyze
node SKILLS/motion-design/scripts/render.mjs my-film/index.html --quality draft --out my-film/renders/draft.mp4
python SKILLS/motion-design/scripts/media.py verify my-film/renders/draft.mp4 --expect-audio absent
```

The starter is silent. Pass `--audio mix.wav` for a soundtrack and omit `--quality draft` for final output. Set `--browser` to your Chrome executable if discovery fails. See [rendering](SKILLS/motion-design/references/render.md) and [delivery](SKILLS/motion-design/references/delivery.md) for capture modes, codecs and alpha.

In the starter, the analyzer flags the fast horizontal transition around six seconds and reports that it cannot inspect the particle canvas. Watch the rendered cut to assess both. In your own scene, let readers finish each line before the transition starts.

## Learn from the examples

[![Tempo](docs/assets/tempo.webp)](examples/studies.js)

- **Coil, Fold and Bloom** use one [Blender scene](examples/coil.py) and three periodic paths. Scrub the sculpture on the homepage to inspect a seam.
- **Tempo, Afterglow, Orbit and Signal** share a [frame-driven canvas composition](examples/studies.js). Each loop runs for four seconds. The [example guide](examples/README.md) covers rendering, the [original score](examples/score.mjs) and the [24-second edit](examples/reel.py).
- **Cozy Studio and TokenUsage** are Spanish-language product films. They use artwork and sample data from the original projects. Open a study to watch it and copy the creative brief.

[![Orbit](docs/assets/orbit.webp)](https://gvastethecreator.github.io/motion-design-skill/#showcase)

## What to check

The [critique workflow](SKILLS/motion-design/references/qa.md) combines playback at speed, stills and technical inspection. The DOM analyzer cannot see motion drawn inside a canvas. Inspect those frames and watch the exported file. Flash screening is preliminary and does not certify accessibility.

- [Direct a sequence](SKILLS/motion-design/references/direction.md) and [choose a pace](SKILLS/motion-design/references/pace-profiles.md).
- [Build an interactive transition](SKILLS/motion-design/references/web-runtime.md) or [stage a presentation](SKILLS/motion-design/references/presentations.md).
- [Sync picture to sound](SKILLS/motion-design/references/audio.md) and [check the result](SKILLS/motion-design/references/qa.md).

## Site and tests

```sh
python SKILLS/motion-design/evals/test_media.py
node SKILLS/motion-design/scripts/render.mjs docs/index.html --root docs --serve
```

The site is static. GitHub Pages serves `/docs` on `main`. Preview it with the command above, which supports byte ranges for video seeking. To update the site, change the files under `docs/`, check the controls and push to `main`.

## License

[MIT](LICENSE) for the skill, site and original examples. See [credits](CREDITS.md) for font licenses, product artwork and tools.
