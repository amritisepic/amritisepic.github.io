# amritisepic.github.io

This is my portfolio site: static HTML, CSS, and one small script, served by GitHub Pages.

- `index.html`: name, summary, project boxes, experience, and education
- `projects/<name>/index.html`: one paper-style page per project
- `assets/site.css`: all styles. `assets/net.js`: the background network. It scrolls with the page, the cursor drags nearby nodes (scrolling past a still cursor counts as moving it), it draws at reduced strength behind text, and a pulse runs backward through the layers like backprop (still on touch screens and with reduced motion). A switch in the page footer turns it off and is remembered per browser; it also turns itself off if frames drop under about 30 fps.
- `assets/fonts/`: Cascadia Mono, self-hosted (SIL Open Font License).
- `assets/img/`: project images. The I-JEPA images are from MVTec AD (CC BY-NC-SA 4.0), modified to outline each defect from its ground-truth mask.
- `_build/`: `python _build/build.py` regenerates `index.html` and the project pages, including charts, from the templates and result CSVs (needs pandas). GitHub Pages ignores this folder.

To add a project, add a template in `_build/`, add a box to `_build/index_template.html`, and add both to `build.py`.
