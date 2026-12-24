# Hollow Meridian (Chapter I)

A two-player online mystery for phones. Needs Node 22 or newer. No packages to install.

```
npm start      # serves on http://localhost:8080 (set PORT to change)
npm test       # two clients play the whole chapter
node test/social.js
```

## Play on two phones
- **Same Wi-Fi:** run it on a computer, then open `http://<computer's local IP>:8080` on both phones.
- **Different networks:** deploy the folder to a host that runs Node and supports WebSockets, behind HTTPS. Keep `data/` on a persistent disk or saves are lost.

One player taps **Create private room**; the other enters the code and taps **Join**. Or both tap **Find a partner**.

Controls: left circle to move, hand to interact, Journal for your private knowledge.

## Known limits
- Browser game, not yet a store app. No voice chat. 2D, not 3D.
- A server restart ends live rooms; each pair's last checkpoint is kept.
- Meant for testing with friends, not yet hardened for public traffic.
