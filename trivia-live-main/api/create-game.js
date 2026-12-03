import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

// Convert phone numbers to one consistent format: +1XXXXXXXXXX
function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  throw new Error(
    `Invalid phone number: ${phone}. Enter a 10-digit US phone number.`
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  let gameId = null;

  try {
    const { gameName, players, questions } = req.body || {};

    if (!gameName || !String(gameName).trim()) {
      return res.status(400).json({
        success: false,
        message: "Please enter a game name."
      });
    }

    if (!Array.isArray(players) || players.length < 1 || players.length > 25) {
      return res.status(400).json({
        success: false,
        message: "A game must have between 1 and 25 players."
      });
    }

    if (!Array.isArray(questions) || questions.length < 1 || questions.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Add between 1 and 500 complete questions before starting the game."
      });
    }

    const preparedQuestions = questions.map((question, index) => ({
      question_number: index + 1,
      question_text: String(question.question_text ?? question.question ?? question.text ?? "").trim(),
      category: String(question.category ?? "General"),
      difficulty: String(question.difficulty ?? "medium"),
      answer_type: String(question.answer_type ?? question.answerType ?? "text"),
      choices: question.choices ?? [],
      correct_answer: String(question.correct_answer ?? question.answer ?? question.correctAnswer ?? "").trim(),
      acceptable_alternatives: Array.isArray(question.alternatives)
        ? question.alternatives.join("\n")
        : String(question.acceptable_alternatives ?? question.alternatives ?? ""),
      explanation: String(question.explanation ?? "")
    }));

    if (preparedQuestions.some(question => !question.question_text || !question.correct_answer)) {
      return res.status(400).json({
        success: false,
        message: "Every question needs both question text and a correct answer."
      });
    }

    // Validate and normalize all players before creating the game.
    const preparedPlayers = players.map(player => {
      const name = String(player.name || "").trim();

      if (!name) {
        throw new Error("Every player needs a name.");
      }

      return {
        name,
        phone_number: normalizePhone(player.phone_number)
      };
    });

    const phoneNumbers = preparedPlayers.map(p => p.phone_number);

    if (new Set(phoneNumbers).size !== phoneNumbers.length) {
      return res.status(400).json({
        success: false,
        message: "The same phone number cannot be entered twice in one game."
      });
    }

    // Create a separate game.
    const { data: game, error: gameError } = await supabase
      .from("games")
      .insert({
        name: String(gameName).trim(),
        status: "waiting",
        current_question_number: 1,
        question_duration_seconds: 30
      })
      .select()
      .single();

    if (gameError) throw gameError;

    gameId = game.id;

    const savedPlayers = [];

    // Find or create each permanent player using their phone number.
    for (const player of preparedPlayers) {
      const { data: directoryPlayer, error: directoryError } =
        await supabase
          .from("player_directory")
          .upsert(
            {
              phone_number: player.phone_number,
              name: player.name,
              updated_at: new Date().toISOString()
            },
            {
              onConflict: "phone_number"
            }
          )
          .select()
          .single();

      if (directoryError) throw directoryError;

      // Connect the permanent player identity to this particular game.
      const { data: gamePlayer, error: gamePlayerError } =
        await supabase
          .from("game_players")
          .insert({
            game_id: gameId,
            player_id: directoryPlayer.id,
            total_score: 0
          })
          .select()
          .single();

      if (gamePlayerError) throw gamePlayerError;

      // Keep the existing players table working for compatibility.
      const { data: legacyPlayer, error: legacyError } =
        await supabase
          .from("players")
          .insert({
            game_id: gameId,
            name: player.name,
            phone_number: player.phone_number,
            total_score: 0
          })
          .select()
          .single();

      if (legacyError) throw legacyError;

      savedPlayers.push({
        ...legacyPlayer,
        player_id: directoryPlayer.id,
        game_player_id: gamePlayer.id,
        name: player.name,
        phone_number: player.phone_number
      });
    }

    const questionRows = preparedQuestions.map(question => ({
      game_id: gameId,
      ...question
    }));
    const { data: savedQuestions, error: questionsError } = await supabase
      .from("questions")
      .insert(questionRows)
      .select("id, question_number");

    if (questionsError) throw questionsError;

    return res.status(200).json({
      success: true,
      message: `Game created with ${savedPlayers.length} players and ${savedQuestions.length} questions.`,
      game,
      players: savedPlayers,
      questionCount: savedQuestions.length
    });

  } catch (error) {
    // Clean up a partially created game if something failed.
    if (gameId) {
      // Best-effort rollback so a failed setup does not leave a half-created game.
      await supabase.from("answers").delete().eq("game_id", gameId);
      await supabase.from("round_scores").delete().eq("game_id", gameId);
      await supabase.from("questions").delete().eq("game_id", gameId);
      await supabase.from("game_display_state").delete().eq("game_id", gameId);
      await supabase.from("players").delete().eq("game_id", gameId);
      await supabase.from("game_players").delete().eq("game_id", gameId);
      await supabase.from("games").delete().eq("id", gameId);
    }

    console.error("Create game error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not create the game.",
      details: error.message || "Unknown error."
    });
  }
}
