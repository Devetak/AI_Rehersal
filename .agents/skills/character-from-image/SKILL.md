---
name: character-from-image
description: Adapt the illustrated partner in AI Rehearsal from a supplied reference photo. Use when the user asks for a new talking portrait.
---

# Character from image

Inspect the supplied image. If several people appear and the intended subject is unclear, ask which person to draw. If the image is missing, ask for the reference. Keep photos and identifying metadata out of the app.

Work in the main app’s [portrait](../../../web/portrait.js). Leave the demos, voice choices, scenes, credentials and controls alone. Check the [stage](../../../web/index.html) and its [layout](../../../web/style.css) before changing the SVG.

## Draw the portrait

Use the silhouette, hair, jaw, neck, shoulders and clothing to establish the likeness. Match the distance between the eyes with one uniform scale. Position the hairline, nose, mouth and chin relative to the midpoint between the eyes.

Keep the neck behind the jaw, the eye group separate from the brows, and the teeth inside the mouth. Move the blink and jaw transform origins and the animated paths in `speak` to match the new landmarks. Keep user text, photo data and URLs out of SVG markup.

Preserve `window.portrait.scene(mode)` for pitch, car and custom scenes. Preserve `window.portrait.speak(level)`, where zero closes the mouth and one opens it fully. Respect reduced motion and keep the preview captions.

## Review

Use the free preview from [Rehearse.command](../../../Rehearse.command) to inspect the portrait. Check the face at rest, blinking and speaking. Confirm that the teeth stay inside the lips, the mouth closes after speech, and the face fits a narrow screen. Preview needs no camera, microphone, search or paid call.

Report the file changed and what you could verify. Mention that the mouth follows speech intensity approximately.
