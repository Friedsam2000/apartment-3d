# Apartment 3D

A 3D model of my flat that runs in the browser. I use it to try out furniture layouts before I carry anything.

Live: https://samuelzeitler.com/apart

![Draft 5 in the viewer](docs/overview.jpg)

## Try it

Open `apartment.html` in a browser. It is one file and works offline.

- Computer: drag a piece to move it, `Q` and `E` turn it, `W A S D` move the view, the right mouse button turns the view, the wheel zooms.
- Phone: tap a piece, then drag it. One finger turns the view, two fingers zoom.
- `apartment.html#full=1` opens the full panel: add and remove pieces, evening light, and a check for blocked doors and narrow paths.

## What is inside

- `model/apartment.json`: rooms, walls, doors and furniture in metres, measured from a phone scan and checked with a tape.
- `model/layouts/`: the drafts. Each one only lists what it changes.
- `viewer/src/`: the viewer, written with [three.js](https://threejs.org). Every piece of furniture is built in code, there are no downloaded 3D models.
- `viewer/build_viewer.py`: packs everything into one HTML file.

## Build

Needs Python 3 and npm.

```
cd viewer/vendor && npm ci && cd ../..
python3 viewer/build_viewer.py app -o apartment.html --layouts model/layouts --title "Apartment 3D"
```

To use it for another flat, replace `model/apartment.json` and the files in `model/layouts/`.
