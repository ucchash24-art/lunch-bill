# Project Shift

An arcade racer with two worlds on one road. The Present is a coast road at golden hour, full of traffic and police. The Echo is the same road at night in a neon city, with its own dangers. Press one button to cross between them, instantly, and use it to get past what cannot be steered around.

    npm install
    npm run dev      # http://localhost:5173
    npm run build    # static files in dist/
    npm test

Needs a browser with WebGL 2 and hardware acceleration.

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Change lane | Left / Right or A / D | Swipe | D-pad or left stick |
| Boost | Up or W | Swipe up | A |
| Brake; brake then steer to drift | Down or S | Swipe down | B |
| **Shift worlds** | Space or Shift | Shift button | X or right shoulder |
| Pause | Esc or P | Button, top right | Start |

## How to score

- Pass close to things. Each near miss pays, fills boost and raises the multiplier.
- Shift at the last moment. The later you cross, the more a dodge is worth.
- Glowing outlines show what is solid in the *other* world. Read them before you cross.
- The Echo drains energy; the Present refills it.
- With police on you, fill the bar to escape. It fills fastest in the Echo.
- Light bridges exist only in the Echo and carry you over everything.
- Every tunnel splits. The side you take chooses the next district.

Coins buy three more cars and four upgrades. The daily run gives everyone the same road and one twist, by date. Records are kept in this browser only.

If it runs slowly, lower Settings > Graphics. `?q=low`, `medium`, `high` or `ultra` on the address does the same for one visit.

[How it works](docs/DESIGN.md) · [Credits](CREDITS.md)
