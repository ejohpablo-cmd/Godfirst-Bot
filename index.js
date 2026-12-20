const express = require("express");
const app = express();
app.use(express.json());

const sessions = {}; // remembers each user's current quiz question

const eightBall = [
  "Yes.", "No.", "Definitely!", "Not a chance.",
  "Ask again later.", "Very likely.", "I doubt it.", "Without a doubt."
];

const categories = {
  computers: 18, science: 17, math: 19, general: 9,
  history: 23, geography: 22, sports: 21, animals: 27, music: 12
};

const menu =
`🤖 *Godfirst Commands*
!define <word>
!joke
!quote
!fact
!trivia
!quiz <topic>
!answer <A/B/C/D>
!flip
!roll
!8ball <question>
!menu

Quiz topics: ${Object.keys(categories).join(", ")}`;

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Bad response");
  return res.json();
}

function shuffle(arr) {
  return arr.sort(() => Math.random() - 0.5);
}

async function askQuestion(user, categoryId) {
  let url = "https://opentdb.com/api.php?amount=1&type=multiple&encode=url3986";
  if (categoryId) url += "&category=" + categoryId;
  const data = await getJSON(url);
  const q = data.results && data.results[0];
  if (!q) return "No question available right now. Try again in a few seconds.";
  const dec = decodeURIComponent;
  const correct = dec(q.correct_answer);
  const options = shuffle([correct, ...q.incorrect_answers.map(dec)]);
  const letters = "ABCD";
  sessions[user] = { letter: letters[options.indexOf(correct)], correct };
  return (
    "❓ " + dec(q.question) + "\n\n" +
    options.map((o, i) => letters[i] + ") " + o).join("\n") +
    "\n\nReply with !answer A, B, C or D"
  );
}

async function handleMessage(user, text) {
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1).join(" ");

  try {
    switch (cmd) {
      case "!menu":
      case "!help":
        return menu;

      case "!ping":
        return "pong 🏓";

      case "!flip":
        return Math.random() < 0.5 ? "🪙 Heads" : "🪙 Tails";

      case "!roll":
        return "🎲 You rolled " + (Math.floor(Math.random() * 6) + 1);

      case "!8ball":
        if (!args) return "Ask a question, e.g. !8ball will I pass?";
        return "🎱 " + eightBall[Math.floor(Math.random() * eightBall.length)];

      case "!define": {
        if (!args) return "Usage: !define <word>";
        const res = await fetch(
          "https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(args)
        );
        if (!res.ok) return "No definition found for \"" + args + "\".";
        const data = await res.json();
        const m = data[0].meanings[0];
        return "📖 *" + args + "* (" + m.partOfSpeech + ")\n" + m.definitions[0].definition;
      }

      case "!joke": {
        const j = await getJSON("https://official-joke-api.appspot.com/random_joke");
        return "😂 " + j.setup + "\n\n" + j.punchline;
      }

      case "!quote": {
        const data = await getJSON("https://zenquotes.io/api/random");
        return "💬 \"" + data[0].q + "\"\n— " + data[0].a;
      }

      case "!fact": {
        const f = await getJSON("https://uselessfacts.jsph.pl/api/v2/facts/random?language=en");
        return "🧠 " + f.text;
      }

      case "!trivia":
        return await askQuestion(user, null);

      case "!quiz": {
        const topic = args.toLowerCase();
        if (!topic) return "Usage: !quiz <topic>\nTopics: " + Object.keys(categories).join(", ");
        if (!categories[topic]) return "Unknown topic. Topics: " + Object.keys(categories).join(", ");
        return await askQuestion(user, categories[topic]);
      }

      case "!answer": {
        const s = sessions[user];
        if (!s) return "No active question. Use !trivia or !quiz <topic> first.";
        const guess = args.trim().toUpperCase();
        if (!"ABCD".includes(guess) || guess.length !== 1) return "Reply with !answer A, B, C or D";
        delete sessions[user];
        if (guess === s.letter) return "✅ Correct! " + s.correct;
        return "❌ Wrong. The answer was " + s.letter + ") " + s.correct;
      }

      default:
        return "Unknown command. Type !menu";
    }
  } catch (err) {
    console.error(err);
    return "Something went wrong. Try again in a moment.";
  }
}

// Test route (browser) for now
app.get("/test", async (req, res) => {
  const reply = await handleMessage(req.query.user || "me", req.query.msg || "");
  res.type("text/plain").send(reply);
});

app.listen(process.env.PORT || 3000, () => console.log("Godfirst running on port 3000"));

// WhatsApp webhook
app.get("/webhook", (req, res) => {
  if (
    req.query["hub.mode"] === "subscribe" &&
    req.query["hub.verify_token"] === process.env.VERIFY_TOKEN
  ) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    const msg = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg || msg.type !== "text") return;
    console.log("Incoming:", msg.from, msg.text.body);
    const reply = await handleMessage(msg.from, msg.text.body);
    const r = await fetch(
      `https://graph.facebook.com/v21.0/${process.env.PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.WHATSAPP_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: msg.from,
          text: { body: reply },
        }),
      }
    );
    console.log("Send result:", r.status, await r.text());
  } catch (e) {
    console.error("Webhook error:", e);
  }
});

app.get("/privacy", (req, res) => {
  res.send("<h1>Godfirst Privacy Policy</h1><p>Godfirst is a personal WhatsApp bot. It only processes the messages sent to it in order to reply to commands. It does not sell or share personal data. Contact: ejohpablo@gmail.com</p>");
});
