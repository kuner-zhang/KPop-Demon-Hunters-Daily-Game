WEBSITE IMAGES
==============

Put images for the website itself in this folder, using these exact file names.
Any image type works (.png, .jpg, .jpeg, .webp, .gif, .svg). Every image is optional:
leave one out and the site uses its default look.

  background.jpg           Background for every page
  background-home.jpg      Background for the home page only (overrides background)
  background-character.jpg Background for the character game only
  background-quote.jpg     Background for the quote game only
  background-song.jpg      Background for the song game only
  background-picture.jpg   Background for the picture game only
  background-emoji.jpg     Background for the emoji game only

  logo.png                 Shown next to "KPop Demon Hunters Daily" at the top of every page
  favicon.png              Little icon in the browser tab (uses logo.png if this is missing)

  card-character.jpg       Picture on the home page's Character game card
  card-quote.jpg           Picture on the home page's Who Said It? card
  card-song.jpg            Picture on the home page's Song card
  card-picture.jpg         Picture on the home page's Picture card
  card-emoji.jpg           Picture on the home page's Emoji card

Tips
- Backgrounds are darkened so text stays readable. To change how dark, edit the two
  numbers in "body.has-bg" near the top of css/style.css.
- Card pictures are cropped to a 16:9 rectangle, so wide images look best.
- Logos look best as a .png with a transparent background, about 40 px tall on screen.
- Keep backgrounds reasonably small (under ~1 MB) so the site loads fast.

After adding or changing images, run:   python build.py
