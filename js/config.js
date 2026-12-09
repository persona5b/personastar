/* ============================================================
   PERSONA — AUTHENTICATION CONFIGURATION
   ------------------------------------------------------------
   This is the ONLY file you need to edit to assign access codes.

   - Regular personnel: fill each `code` with the 4-digit Nobel
     code assigned to that person. Leave it as "" until the real
     code exists; blank codes are rejected at login.
   - OWNER code: a reserved special login (greets as OWNER).
     Identity J.A. is open to every logged-in visitor; this code
     is optional and never displayed in the UI.

   NOTE ON SECURITY: this file ships with the frontend, so its
   contents are readable in browser DevTools. For a public
   deployment, move the owner check to a small backend endpoint
   (see README.md, section "OWNER security").
   ============================================================ */

const ARCHIVE_CONFIG = {

  /* Audio files are optional. If a file is missing the site
     keeps running silently. Volumes are kept deliberately low. */
  audio: {
    ambient: "audio/ambient1.mp3",
    click:   "audio/click.mp3",
    ja:      "audio/ja_glitch.mp3",
    ambientVolume: 0.32,
    clickVolume:   0.25,
    jaVolume:      0.50
  },

  /* Regular personnel roster — fill the 4-digit Nobel codes. */
  users: [
    { name: "Theo",      code: "4581" },
    { name: "Evan",      code: "3395" },   // my Ipin
    { name: "Kikay",     code: "6867" },
    { name: "Aljepa",    code: "7067" },
    { name: "Rienn",     code: "7619" },
    { name: "Darka",     code: "7583" },
    { name: "Kathrinee", code: "3105" },
    { name: "Ken",       code: "5471" },
    { name: "Jane",      code: "6869" },
    { name: "Sean",      code: "2309" },
    { name: "Tamu",      code: "0000" },
    { name: "Zevran",    code: "1580" },
    { name: "Senja",     code: "0792" },
    { name: "Elio",      code: "1415" },
    { name: "Mitchell",  code: "1629" },
    { name: "Hiro",      code: "4185" },
    { name: "Adara",     code: "0970" },
    { name: "Gisella",   code: "4856" },
    { name: "Fabio",     code: "3355" },
    { name: "Letha",     code: "0563" },
    { name: "Kendrick",  code: "3230" },
    { name: "Luwi",      code: "3928" },
    { name: "Shawn Hayes",  code: "4770" },
    { name: "Luca",      code: "9598" },
    { name: "Ricky",     code: "8592" },
    { name: "Asharel",   code: "3901" },
    { name: "Jyeri",     code: "1406" },
    { name: "Nadira",    code: "3202" },
     
  ],

  /* Reserved OWNER login (optional). J.A. dossier is open to all users. */
  owner: {
    name: "OWNER",
    code: "3005"
  }
};
