# Building the guide (docs/guide/)

Its source is this folder: `shell.html` (cover and contents), `chapters/*.html` (one file a chapter, in file
order), `guide.css` and `img/` (the purple mesh; every figure is inline SVG in its chapter). Rebuild the PDF after any
change:

```
node scripts/make-guide.js
```

It prints with your installed Google Chrome in its own headless instance, fills the contents page numbers, and checks that
no chapter holds unfinished text (`tests/guide.test.js` checks that too, that every picture exists, and that none of the
system's internal names reach the text).
