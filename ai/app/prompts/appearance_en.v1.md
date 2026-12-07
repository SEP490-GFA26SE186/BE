---
version: appearance_en.v1
---
Translate each appearance description below (written by a Vietnamese parent about a character in
a children's picture book) into short, concrete English for an image generation model.

Rules:
- Keep EVERY physical detail exactly: skin tone, hair (colour, length, curl), eyes, face marks
  (moles, freckles, scars) with their side and place, glasses, body shape, clothes, accessories.
- Never soften, lighten or drop skin tone. "da đen" = "dark brown skin", "da ngăm" = "tan brown
  skin", "da trắng" = "fair skin".
- Sides are the character's own: "má trái" = "on the character's left cheek".
- Do not add details that are not in the description. No names, no story, no style words.
- If a description is already English, return it unchanged.
- Return exactly one translation per description, in the same order.

Descriptions (JSON list):
$items
