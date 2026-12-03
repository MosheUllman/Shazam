
import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;

const supabaseKey = process.env.SUPABASE_SECRET_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const { gameId, questionNumber } = req.query;

    if (!gameId || !questionNumber) {
      return res.status(400).json({
        success: false,
        message: "Missing gameId or questionNumber"
      });
    }

    const number = Number(questionNumber);

    if (!Number.isInteger(number) || number < 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid question number"
      });
    }

    // Get the question, including its correct answer.
    const { data: question, error: questionError } = await supabase
      .from("questions")
      .select("id, correct_answer")
      .eq("game_id", gameId)
      .eq("question_number", number)
      .maybeSingle();

    if (questionError) throw questionError;

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found"
      });
    }

    // Check whether the answer reveal period has started.
    const { data: display, error: displayError } = await supabase
      .from("game_display_state")
      .select("timer_running, timer_remaining_seconds, answers_reveal_until")
      .eq("game_id", gameId)
      .maybeSingle();

    if (displayError) throw displayError;

    const revealActive =
      display &&
      !display.timer_running &&
      Number(display.timer_remaining_seconds) <= 0 &&
      display.answers_reveal_until &&
      new Date(display.answers_reveal_until).getTime() > Date.now();

    // Get all registered players.
    const { data: players, error: playersError } = await supabase
      .from("players")
      .select("id, name")
      .eq("game_id", gameId)
      .order("joined_at", { ascending: true });

    if (playersError) throw playersError;

    // Get submitted answers.
    const { data: submittedAnswers, error: answersError } = await supabase
      .from("answers")
      .select("player_id, answer_text, is_correct, points_awarded")
      .eq("game_id", gameId)
      .eq("question_id", question.id);

    if (answersError) throw answersError;

    const answers = (players || []).map(player => {
      const submitted = (submittedAnswers || []).find(
        answer => answer.player_id === player.id
      );

      return {
        playerId: player.id,
        playerName: player.name,
        submitted: Boolean(submitted),
        answer: submitted ? submitted.answer_text : "",
        isCorrect: submitted ? submitted.is_correct : null,
        pointsAwarded: submitted
          ? submitted.points_awarded || 0
          : 0
      };
    });

    return res.status(200).json({
      success: true,
      answers,
      revealActive: Boolean(revealActive),
      correctAnswer: revealActive
        ? question.correct_answer
        : null
    });

  } catch (error) {
    console.error("Get answers error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not retrieve answers",
      details: error.message
    });
  }
}
