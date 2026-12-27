# Norvane One

A scroll-driven site for a fictional watch brand. The film at the top is 3D rendered from the model in `src/watch.js`; the same model runs live in the "In your hands" section.

    npm install
    npm run dev        # http://localhost:4190
    npm run build      # static site in dist/, ready for any host

## Re-rendering the film

The frames in `public/film` and the photos in `public/stills` are rendered from code with headless Chrome. The renderer runs its own private server, so the site can be edited while it works:

    cd tools && npm install && cd ..
    node tools/film.mjs test      # quick previews in .preview/
    node tools/film.mjs pace      # plans when each picture is taken (run after changing tools/shots.js)
    node tools/film.mjs wide      # 325 frames, 1920 x 1080 (computers)
    node tools/film.mjs mid       # 450 frames, 1200 x 1500 (tablets, square windows)
    node tools/film.mjs tall      # 408 frames, 1080 x 1920 (phones)
    node tools/film.mjs stills    # the photos
    node tools/film.mjs publish   # moves finished frames into public/film
    node tools/film.mjs frame     # measures where the watch sits in each picture (see FRAME in tools/shots.js)
    node tools/film.mjs env       # saves the studio reflections for the live 3D (run after changing the studio)

The pictures are not evenly spaced. `pace` measures how far the watch moves and puts many pictures where a lot moves and few where little does, so nothing jumps far from one picture to the next. The page then melts neighbouring pictures into each other while scrolling and rests on a single sharp one (`src/film-core.js`, in a background thread).

A stopped run resumes where it left off; delete frames in `.render/` to render them again. Camera moves and timing are in `tools/shots.js`; caption timing is the `data-in` / `data-out` values in `index.html`.

To rebrand: the name on the dial is the `name` option of `createWatch`, colours are at the top of `src/style.css` and in the materials in `src/watch.js`.

## The 3D watch on another page

The build also writes `embed/watch.js`, the live 3D watch without the rest of the site. A page on the same address can load it; how is explained in `src/embed.js`.
