# Character studio

Makes 3D people with [Google GNM](https://github.com/google/GNM) and saves them as GLB files. It runs only on this PC and is not part of the game: players never download it, and nothing here changes the game.

## Use it

1. Open `setup.bat` once. It needs Python 3.12, about 300 MB of download and about 500 MB of free space, and ends with its own tests.
2. Open `make-character.bat` and type any whole number. Each number is a different person, and the same number always gives the same one.
3. The 3D view opens in your browser. Drag to turn, scroll to zoom, and use the sliders for the face. The file is in `studio/characters`.

For more choices, run `character.py` with the studio's Python: `--name`, `--variety` (0 is the average person, 1 the full range), `--skin`, `--eyes`, `--shirt`, `--shorts` (web colours such as `#b98058`).

## What is in a file

About 74,000 triangles, a 64-bone skeleton (fingers included), and five expressions: blink, smile, surprise, sad, talk. Colours are stored on the points, so there are no textures.

## Limits

- GNM has no hair, clothes or skin colours. The skin colour, eye colour, T-shirt and shorts are added by `character.py`.
- GNM's body is an early version. Deep bends can lose some shape, and it was measured mostly from adults in North America and Europe.
- The files are too heavy for the game as they are, and the game does not read GLB files.
- Making a person from a photo is not installed. It works for heads only and needs about 3.5 GB of extra models.

## Where things are

GNM, its models and its Python live in `GrandCityStudio` in your user folder, because Windows cannot hold them inside a folder with a path as long as this one. Delete that folder to uninstall. `setup.py` always fetches the same tested version and checks the models.

## If something goes wrong

- **"Python 3.12 is missing":** install it from python.org, then open `setup.bat` again.
- **Setup stopped:** check the internet connection and free disk space, then open it again. It carries on where it stopped.
- **"This character could not be opened":** make the character first, and check the name after `?name=` in the address.

## Licence

GNM's code and models are Apache 2.0, which allows commercial use. Its licence is in `GrandCityStudio\gnm\LICENSE`; keep the credit to Google GNM if you share the models themselves.
