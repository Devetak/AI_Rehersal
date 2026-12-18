---
name: character-from-image
description: Turn a supplied photo, image file, or linked portrait into an original illustrated talking character for the Rehearsal demo. Use when someone asks for a character who looks like them or a person in a reference image.
---

# Character from image

Use the supplied picture as visual reference. Open the attachment, local image or linked image itself. For a profile page, check the actual portrait. If it is inaccessible, request an upload. If the photo contains several people and the target is ambiguous, ask which person to draw.

Locate the demo at the folder three levels above this skill directory. Read [the portrait](../../../web/portrait.js) and inspect [the stage](../../../web/index.html). Preserve the current app, scenes, credentials and voice settings unless the user asks to change them. Keep source photos and identifying metadata out of the web folder. A likeness does not require storing or sending a copy of the photo.

## Draw the character

- Match the silhouette first. Compare hairline, part, face length, jaw taper, neck and shoulders. Note distinctive visible details such as an asymmetric lock, glasses or a collar pattern. Keep features that define the subject consistent across scenes.
- Map the eye centres to the existing SVG face. Use the ratio of target to reference eye spacing as a uniform scale. Position the hairline, nose, corners of the mouth and chin relative to the midpoint between the eyes. Adapt pose and perspective by eye.
- Draw the new face in SVG layers. Keep the neck behind the jaw, the eye group separate from the brows, and the mouth interior and teeth inside the lip outline. Update the blink and mouth transform origins and the paths in `speak` to match the new landmarks.
- Keep `window.portrait.scene(mode)` and `window.portrait.speak(level)` callable. Zero closes the mouth, one gives the widest opening. Preserve reduced motion and the caption fallback. Keep photo data, URLs and scene text out of SVG markup.

## Check the result

Open [the free preview](../../../web/index.html). Compare the face at rest with the reference, then play a line and watch the eyes and mouth. Check the teeth stay inside the lips, the mouth returns to rest after stopping, and the face fits a narrow screen. Preview needs no camera, microphone, search or paid session.

Tell the user where to open the result and how closely the animation follows speech. Distinguish any unverified live behavior from what you actually saw.
