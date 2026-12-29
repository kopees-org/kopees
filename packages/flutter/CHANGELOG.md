## Unreleased

- Fonts: a flow can use any of about 2,000 free Google fonts, your own font files or the phone's own styles, for the whole flow or one text. Files are downloaded once and kept. Until a font is there, or when it can't be loaded, people see the phone's own letters.
- Text styles: weight, italic, underline, strikethrough, capitals and letter spacing for headings, subtexts, badges and buttons.

## 0.2.0

- Shapes: rectangle, circle, triangle, diamond, hexagon, star, line and arrow, with a color, gradient, outline, size and turn. 0.1.0 leaves them out and shows the rest of the screen.
- Layers: elements lie in front of or behind each other as set in Studio.
- Videos in pictures and screen backgrounds, with the new `video` option and the player your app uses, such as `video_player`. The still picture shows first and the video loads after it. Without the option, or with "reduce motion" on, people see the picture.
- Lottie animations can have a still picture. It shows until the animation is there, and in its place when it can't be shown. With "reduce motion" on, a looping animation plays once.
- Answer tiles show a PNG picture without the white edge that other pictures get, so cut-outs stand on the tile itself.

## 0.1.0

The first version: flows drawn with Flutter's own widgets on iPhone and Android, the saved and bundled flow for when there is no network, analytics, and a setup check.
