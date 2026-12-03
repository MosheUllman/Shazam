
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "POST required"
    });
  }

  try {
    const elevenLabsKey = process.env.ELEVENLABS_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (!elevenLabsKey) {
      return res.status(500).json({
        success: false,
        message: "ElevenLabs API key is missing."
      });
    }

    const {
      text,
      voiceId,
      mode,
      answers = [],
      energy = "high",
      recentCommentary = []
    } = req.body || {};

    let speechText = text;

    const selectedVoice =
      voiceId ||
      process.env.ELEVENLABS_VOICE_ID ||
      "JBFqnCBsd6RMkjVDRZzb";

    let voiceSettings = {
      stability: 0.40,
      similarity_boost: 0.80,
      style: 0.65,
      use_speaker_boost: true
    };

    // Yeshivish AI HOST COMMENTARY
    if (mode === "commentary") {
      if (!geminiKey) {
        return res.status(500).json({
          success: false,
          message: "Gemini API key is missing."
        });
      }

      const safePlayers = Array.isArray(answers)
        ? answers.map(player => ({
            playerName: String(
              player?.playerName || ""
            ).slice(0, 60),
            submitted: Boolean(
              player?.submitted ||
              player?.answer ||
              player?.submittedAt
            )
          }))
        : [];

      const submitted = safePlayers.filter(
        player => player.submitted
      );

      const waiting = safePlayers.filter(
        player => !player.submitted
      );

      const submittedNames = submitted
        .map(player => player.playerName)
        .filter(Boolean);

      const waitingNames = waiting
        .map(player => player.playerName)
        .filter(Boolean);

      const previousLines = Array.isArray(recentCommentary)
        ? recentCommentary
            .slice(-15)
            .map(line => String(line).slice(0, 200))
        : [];

      const normalizeLine = value =>
        String(value || "")
          .toLowerCase()
          .replace(/[^a-z0-9 ]/g, "")
          .replace(/\s+/g, " ")
          .trim();

      const previousNormalized = new Set(
        previousLines.map(normalizeLine)
      );

      const energyInstruction =
        energy === "maximum"
          ? "Be an absolutely hilarious, over-the-top, energetic game-show host."
          : energy === "medium"
            ? "Be lively, mischievous, funny, and entertaining."
            : "Be goofy, playful, energetic, and naturally funny.";

      const prompt = `
You are the hilarious live announcer of a family trivia game called
"Are You an Ullman?!"

YOUR PERSONALITY:
You are a funny, slightly meshugeneh, Yeshivish Jewish game-show host.
You sound like a real guy at a lively yeshiva family gathering.
You are not a formal announcer or a generic American game-show voice.

${energyInstruction}

YOUR HUMOR AND LANGUAGE:
- Speak mostly in English, but naturally sprinkle in Yeshivish and Yiddish expressions.
- Use expressions like Nu, nu! Oy vey! Gevaldig! Mamash! Chevra!
  What is pshat? A gevaldige chaburah! B'kitzur!
- Make funny comments about the family, the competition, and people taking
  their sweet time answering.
- Use playful yeshiva-style teasing, exaggerated reactions, and ridiculous
  comparisons.
- Sound personal and spontaneous, like you know the people in the room.
- You can joke about a chaburah, a shul, a rebbe, a kugel, a shtender,
  a shmooze, or a family gathering.
- Do not force Yiddish into every sentence. Make it sound natural.
- Be mischievous and funny, never mean or insulting.

EXAMPLES OF THE STYLE:
"Oy vey! What's going on here? We're not running a chaburah, people!"
"Nu, nu, don't all answer at once!"
"That was a gevaldige attempt, chevra!"
"Come on, put down the kugel and send in your answer!"
"Shmuel is already in? Sarah, we're waiting. What's pshat?"
"Five out of thirteen? Nu, that's not exactly a kollel record!"
"Some people are answering, and some people are apparently still in the beis medrash!"
"Gevaldig! We have some serious competition going on here!"

IMPORTANT:
These are examples of the humor and personality. Do not simply repeat them.
Invent fresh jokes and new comments every time.

WHAT YOU ARE ANNOUNCING:
There are ${submitted.length} answers submitted out of ${safePlayers.length} players.

PLAYERS WHO SUBMITTED:
${JSON.stringify(submittedNames)}

PLAYERS WHO HAVE NOT SUBMITTED:
${JSON.stringify(waitingNames)}

YOUR TASK:
Generate ONE short spoken comment, approximately 8 to 22 words.
Make it funny, personal, and entertaining.
You can mention a player's name when it makes sense.
You can tease people who haven't answered yet.
You can comment on how many answers have come in.
You can make a ridiculous Yeshivish comparison.

STRICT RULES:
1. NEVER reveal, guess, hint at, or paraphrase the actual trivia answers.
2. NEVER discuss what a player submitted.
3. NEVER invent player actions or facts.
4. NEVER give a countdown or state how many seconds remain.
5. NEVER repeat the question.
6. Do not insult, embarrass, or humiliate anyone.
7. Do not sound like a corporate announcer.
8. Do not repeat or closely imitate any of the recent lines below.

RECENT HOST LINES:
${JSON.stringify(previousLines)}

Return ONLY the spoken sentence. No quotation marks.
`;

      const model = "gemini-3.5-flash-lite";

      let generatedLine = null;
      let lastError = "";

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const geminiResponse = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": geminiKey
              },
              body: JSON.stringify({
                contents: [
                  {
                    role: "user",
                    parts: [{ text: prompt }]
                  }
                ],
                generationConfig: {
                  temperature: 1.0,
                  topP: 0.95,
                  maxOutputTokens: 120
                }
              })
            }
          );

          if (!geminiResponse.ok) {
            lastError = await geminiResponse.text();

            if (
              ![429, 500, 502, 503, 504].includes(
                geminiResponse.status
              ) ||
              attempt === 3
            ) {
              break;
            }
          } else {
            const data = await geminiResponse.json();

            const candidate = data.candidates?.[0]?.content?.parts
              ?.map(part => part.text || "")
              .join(" ")
              .trim()
              .replace(/^["'“”]+|["'“”]+$/g, "");

            if (
              candidate &&
              !previousNormalized.has(normalizeLine(candidate))
            ) {
              generatedLine = candidate;
              break;
            }
          }
        } catch (error) {
          lastError = error.message;

          if (attempt === 3) break;
        }

        await new Promise(resolve =>
          setTimeout(resolve, attempt * 400)
        );
      }

      // Yeshivish backup lines if Gemini fails.
      if (!generatedLine) {
        console.warn(
          "Gemini commentary unavailable:",
          lastError || "Repeated commentary"
        );

        const backupLines = [
          "Nu, chevra! Are we playing trivia or waiting for the next zman?",
          "Oy vey! Somebody wake up the chevra. The competition is underway!",
          "What is pshat? We need some answers here, not a whole shmooze!",
          "Gevaldig! The pressure is building. Even the shtender is nervous!",
          "Nu nu! This is a family competition, not a three-hour chaburah!",
          "Some people are quick like a gevaldige masmid, and some need a little more time!",
          "Oy! The suspense is getting thicker than a Friday night kugel!",
          "Come on, chevra! Let's see some action. The rebbe is waiting!",
          "Mamash a serious competition! Nobody wants to give up their bragging rights!",
          "Nu, what's happening here? We didn't come all this way for a shmooze!",
          "The competition is heating up. Somebody is going to need a good excuse tonight!",
          "A gevaldige crowd! Now let's see who's got the brains to match!",
          "Oy vey! The family WhatsApp group is going to be busy after this!",
          "Don't be shy, chevra! This isn't your first time answering a question!",
          "We have some serious lomdus in the room. At least that's what everybody claims!",
          "Nu, nu! Even the coffee is getting impatient!",
          "The pressure is on. I hope everybody had a good night's sleep!",
          "This is getting exciting. Somebody call the gabbai!",
          "A little more enthusiasm, chevra! We are not at a levayah!",
          "The competition is mamash gevaldig. Keep those answers coming!"
        ];

        const available = backupLines.filter(
          line => !previousNormalized.has(normalizeLine(line))
        );

        if (available.length === 0) {
          return res.status(204).end();
        }

        generatedLine =
          available[
            Math.floor(Math.random() * available.length)
          ];
      }

      speechText = generatedLine;

      voiceSettings = {
        stability: 0.38,
        similarity_boost: 0.82,
        style: 0.85,
        use_speaker_boost: true
      };
    }

    // NORMAL SPEECH
    if (!speechText || typeof speechText !== "string") {
      return res.status(400).json({
        success: false,
        message: "Speech text is required."
      });
    }

    if (speechText.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Speech is too long."
      });
    }

    // ELEVENLABS
    const speechResponse = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${selectedVoice}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": elevenLabsKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: speechText,
          model_id: "eleven_v4",
          voice_settings: voiceSettings
        })
      }
    );

    if (!speechResponse.ok) {
      const details = await speechResponse.text();

      console.error("ElevenLabs error:", details);

      return res.status(502).json({
        success: false,
        message: "ElevenLabs could not generate speech.",
        details
      });
    }

    const audio = Buffer.from(
      await speechResponse.arrayBuffer()
    );

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audio.length);
    res.setHeader("Cache-Control", "no-store");

    if (mode === "commentary") {
      res.setHeader(
        "X-Host-Commentary",
        encodeURIComponent(speechText)
      );
    }

    return res.status(200).send(audio);

  } catch (error) {
    console.error("Host speech error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Host speech failed."
    });
  }
}
