## 0.3.1

- Flow starts are sent at once. Before, a start waited for a few more events, so analytics could miss people who left a flow early and closed the app.
- Events say which version of the flow the person saw, so results by version are right on phones that show an older, saved flow.

## 0.3.0

- Fonts: a flow can use any of about 2,000 free Google fonts, your own font files or the phone's own styles, for the whole flow or one text. Files are downloaded once and kept. Until a font is there, or when it can't be loaded, people see the phone's own letters.
- Text styles: weight, italic, underline, strikethrough, capitals and letter spacing for headings, subtexts, badges and buttons.
- Icons: icon and button elements can show about 19,000 icons from Phosphor, Material Symbols, Hugeicons, Tabler and Lucide (`iconUrl`), in the element's color. When a picture can't be loaded, people see the built-in icon.
- Interactions: things on a screen can move after a tap, a long press, a swipe or an answer, with the main button, or when the screen opens, and then go to another screen. Backgrounds can have parts that move on their own.
- Results: numbers worked out from answers, such as a quiz score, shown in any text. They come with the answers when the flow ends, under keys such as `calc.score`. Rules can ask for a range of numbers.
- Sounds: 13 built-in ones, or your own file. Pass the new `playSound` option with the player your app uses, such as `audioplayers`. Without it, flows are silent.
- Shaking and tilting: an interaction can start with a shake, and pictures can follow the phone when people tilt it. Pass the new `accelerometer` option, for example with `sensors_plus`. Without it, flows don't react.
- 0.2.0 and older leave interactions, sounds and tilting out, and show a result's fallback text and the built-in icon.

## 0.2.0

- Shapes: rectangle, circle, triangle, diamond, hexagon, star, line and arrow, with a color, gradient, outline, size and turn. 0.1.0 leaves them out and shows the rest of the screen.
- Layers: elements lie in front of or behind each other as set in Studio.
- Videos in pictures and screen backgrounds, with the new `video` option and the player your app uses, such as `video_player`. The still picture shows first and the video loads after it. Without the option, or with "reduce motion" on, people see the picture.
- Lottie animations can have a still picture. It shows until the animation is there, and in its place when it can't be shown. With "reduce motion" on, a looping animation plays once.
- Answer tiles show a PNG picture without the white edge that other pictures get, so cut-outs stand on the tile itself.

## 0.1.0

The first version: flows drawn with Flutter's own widgets on iPhone and Android, the saved and bundled flow for when there is no network, analytics, and a setup check.
