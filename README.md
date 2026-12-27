# Meanwhile

Look at the person, not the captions.

If you use live captions in a conversation, you have to choose between reading the words and looking at the person. Meanwhile notices when you look at them, holds on to what they say, and shows you exactly what you have not read when you look back. If they asked you a question, it goes to the top. The captions never pause.

It also works for following a talk while you take notes.

It uses the [Presage SmartSpectra SDK](https://smartspectra.presagetech.com/) and an ordinary webcam.

## Set up

You need [Node.js 22.12 or newer](https://nodejs.org/) and Windows (x64), a Mac with Apple silicon, or Linux (glibc 2.35 or newer).

```
npm install
npm start
```

Or double-click **Start on Windows** or **Start on Mac or Linux**, which does both.

- **Camera mode** needs a SmartSpectra API key from [physiology.presagetech.com](https://physiology.presagetech.com/auth/login). Paste it when the app asks, or copy `.env.example` to `.env` and put it there.
- **Live microphone mode** works in English, Spanish, German, French and Mandarin. Choose the language in the app and press Download once (57 to 133 MB). From the command line: `npm run get-model -- es`.

## Try it in three minutes

Without a key: choose **Practice chat** and **Simulated face**. Follow the short check, start the conversation, press **Look at Sam**, wait until he asks you something, then press **Look at the screen**.

The quickest look: press **Show me how** on the first screen. It needs no camera and no key.

To hear a full conversation with two women's voices talking to each other, press **Watch the demo**. If a SmartSpectra key is in `.env`, the demo starts the camera path at once. On a computer with no webcam, Spectra reads a face video: she looks at the screen, turns toward Maya and holds that look while Maya talks, then turns back. The captions hold her question until the face looks back. `npm run demo` starts that same demo on its own. Without a key, the demo uses the pretend face.

What went wrong in the recorded demo is written down in `docs/demo-notes.md`.

The demo videos, with sound, are in `demo/`:

- `meanwhile-chat-demo.mp4` — the conversation, with SmartSpectra watching the face
- `meanwhile-voiceover.mp4` — the spoken walkthrough
- `meanwhile-demo.mp4` — both, one after the other

With a key: choose **Practice chat** and **Camera**. Look at a spot beside the screen, as if Sam were sitting there. Then look back.

For a real conversation: choose **Real conversation**, type a name if you like, and put the screen beside the other person. They should sit out of the camera's view, because detection pauses when it sees two faces.

## Which signals it uses

| SmartSpectra signal | What it decides |
|---|---|
| Face points | Whether you are looking at the screen or somewhere else. Head angle, eye opening and iris position are compared with your own poses from the camera check. |
| Validation codes | Face lost or turned away supports "away". Too dark, or two faces, pauses detection instead of guessing. |
| Talking | Who said each line. In a conversation, lines spoken while your lips moved go on the right as "You" and are not counted as missed. Press the name to correct it. In a talk they are labelled "You (probably)". |
| Expression (off by default) | Holding a smile for one second bookmarks the line. Only tested with the simulated face so far. |

Pulse, HRV and breathing are not requested, because this app has no honest use for them.

How the decision works:

- A look-away counts after 1.2 seconds, so blinks and quick glances are ignored. The marker is then placed where the look-away really began.
- A line clears only after you have been looking for as long as it takes to read it.
- The app follows slow changes in how you sit. Pressing Space corrects it at once.
- If face points stop changing, the face is treated as gone, because the SDK can repeat the last points after you leave.

## Readable for more people

- Three text sizes on the first screen, and a caption size slider from 18 to 48 pixels in Settings.
- Missed lines have stripes, a label and a count. Lines you have had time to read get a tick. Nothing depends on colour alone.
- The highlight can be yellow, blue, or stripes with no colour. Light, dark and high-contrast themes.
- Pip, the speech bubble guide, explains each step in writing. With **Read instructions aloud** on, a voice on your computer reads each step, says "look back now" when the screen flashes, and tells you how many lines you missed. It is off by default and never speaks in live microphone mode, where it would end up in the captions.

The default colours were checked with a simulation of three kinds of colour blindness, and in grey. They have not been tested by colour-blind people.

## Keys

Space: I looked away / I am back. J: go to missed lines. Enter: skip to now. B: bookmark. Esc: stop the camera. ?: list the keys.

## Consent and data handling

- **Consent:** the camera is off until you read what it does and agree. Esc turns it off. Everything works without it, using Space.
- **Other people:** before the microphone turns on, the app asks you to tell the people around you, and to ask before saving their words.
- **Stored:** nothing except your display settings and what SmartSpectra keeps on disk for itself (see below). Captions, look-aways and bookmarks stay in memory until you choose "Forget this session" or close the app.
- **Saved only if you ask:** the captions as a text or .vtt file, and your accuracy numbers. Caption files do not say when you looked away.
- **Pictures and sound:** video frames go only to the SmartSpectra SDK running on your computer. Microphone sound goes only to a speech model running on your computer. Neither is written to disk by this app.
- **What leaves your computer:** SmartSpectra sends Presage the API key, IP address, a hashed device ID, session records and usage counts, and downloads models. It keeps a cache on disk. SDK telemetry is switched off. Presage's policy says images, video and face landmarks stay on the device.
- **Presage's AI Insights:** the policy says derived measurements such as heart rate and breathing may be sent during SDK sessions and turned into AI analysis by Anthropic, and that this cannot be switched off. Meanwhile does not request those measurements or show Insights. The SDK's own traffic has not been audited. The consent screen says this before the camera starts.
- **Kept by Presage:** its policy says usage records are kept for up to 365 days. Requests for access or deletion go to support@presagetech.com.
- **Adults only:** Presage requires camera users to be 18 or older, so the app asks. Space-bar mode does not start SmartSpectra.
- **AI services:** Meanwhile calls none itself. See Insights above.
- **Not for watching other people.** There are no attention scores and no reports.
- **Not medical.** It does not detect hearing, attention, fatigue or any condition.

## Limits

- "Who said it" is a guess from lip movement, and you can correct it. Talking over each other can fool it.
- Questions are found by their question mark, so some will be missed. Only checked in English.
- The conversation mode has been tested with computer voices and the simulated face. A test with two real people comes next.
- With an interpreter, choose **My interpreter** in the camera check. Watching them then does not count as looking away. You still need captions, and missed parts come back as written words, not in sign. No interpreter user has tested this yet.
- Glances made with the eyes alone are harder to notice than head movements. The camera check tells you when it cannot tell two poses apart.
- Live captions make mistakes, and each language was only checked on one short sample. The app's own buttons and instructions are in English. "You (probably)" is a guess you can correct.

## How well it works

Tested by the author on a Mac's built-in camera, before the screens were redesigned (the detection has not changed since), 25 prompts in random order:

| | Result |
|---|---|
| Looked down at notes: noticed | 10 / 10 |
| Looked to the side: noticed | 5 / 5 |
| Eyes closed: noticed | 2 / 5 |
| Quick glance: correctly ignored | 4 / 5 |
| False alarms while reading | 2 a minute |

One person and one camera is not proof. Closed eyes are often missed, so do not rely on it. Press Space instead.

## Measure it yourself

After the camera check, choose **Measure accuracy**. It runs 26 prompts in about four minutes and gives you a table to copy. `npm test` checks the logic using a simulated face.

## Earlier work

Marking your place in live captions is not a new idea. Lasecki, Kushalnagar and Bigham tested it with a key press in "Helping Students Keep Up with Real-Time Captions by Pausing and Highlighting" (W4A 2014). Kushalnagar and Kushalnagar studied gaze-controlled replay in "Collaborative Gaze Cues and Replay for Deaf and Hard of Hearing Students" (ICCHP 2014). Meanwhile does it automatically with a webcam.

## Credits

Code: MIT. Practice talk, practice chat and drawings: original, CC0. Face model for the simulated face: MediaPipe canonical face model, Google, Apache 2.0. Demo face clips: a Pexels video of a woman looking at the camera, turning to the side, and turning back, used only because the recording machine has no webcam. Speech recognition: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), Apache 2.0, with the [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR) community models, CC BY-SA, for English, Spanish, German and French, and [a multi-dataset Mandarin model](https://huggingface.co/yuekai/icefall-asr-multi-zh-hans-zipformer-large) by its authors. All are downloaded separately and keep their own licences. Typeface: Lexend, SIL Open Font License 1.1. SmartSpectra SDK: Presage Technologies, under its own licence.
