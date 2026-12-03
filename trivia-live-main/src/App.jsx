import React, { useState, useEffect, useRef } from "react";
import * as XLSX from "xlsx";
import "./style.css";

const PLAYER_COUNT = 25;

const INITIAL_QUESTIONS = Array.from({ length: 25 }, () => ({
  question: "",
  answer: "",
  alternatives: ""
}));

const makePlayers = (count = 25) =>
  Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: i + 1,
    name: "",
    phoneNumber: "",
    scores: Array(count).fill("")
  }));

const normalizeHeader = value =>
  String(value || "").toLowerCase().replace(/[^a-z]/g, "");

function parseRows(rows) {
  if (!rows.length) return [];

  const header = rows[0].map(normalizeHeader);
  const questionIndex = header.findIndex(x =>
    ["question", "questions", "prompt"].includes(x)
  );
  const answerIndex = header.findIndex(x =>
    ["answer", "correctanswer", "correct", "correctanswers"].includes(x)
  );
  const alternativeIndex = header.findIndex(x =>
    ["alternatives", "acceptableanswers", "otheracceptableanswers", "variations", "synonyms"].includes(x)
  );

  const hasHeaders = questionIndex !== -1 && answerIndex !== -1;
  const data = hasHeaders ? rows.slice(1) : rows;

  return data.map(row => ({
    question: String(row[hasHeaders ? questionIndex : 0] ?? "").trim(),
    answer: String(row[hasHeaders ? answerIndex : 1] ?? "").trim(),
    alternatives: String(
      row[hasHeaders && alternativeIndex !== -1 ? alternativeIndex : 2] ?? ""
    ).trim()
  })).filter(q => q.question || q.answer);
}

function parsePastedQuestions(text) {
  const cleaned = text.trim();
  if (!cleaned) return [];

  if (cleaned.includes("\t")) {
    return parseRows(cleaned.split(/\r?\n/).map(line => line.split("\t")));
  }

  const lines = cleaned.split(/\r?\n/);
  const result = [];
  let current = null;

  const save = () => {
    if (current && (current.question || current.answer)) result.push(current);
  };

  for (const originalLine of lines) {
    const line = originalLine.trim();
    if (!line) continue;

    const answerMatch = line.match(/^(?:answer|correct answer|A)\s*[:\-]\s*(.*)$/i);
    const alternativesMatch = line.match(/^(?:alternatives|acceptable answers|other answers)\s*[:\-]\s*(.*)$/i);
    const numbered = line.match(/^(?:question\s*)?\d+[.)\-:]\s*(.*)$/i);
    const qPrefix = line.match(/^Q\s*[:\-]\s*(.*)$/i);

    if (answerMatch && current) {
      current.answer = answerMatch[1].trim();
    } else if (alternativesMatch && current) {
      current.alternatives = alternativesMatch[1].trim();
    } else if (numbered || qPrefix) {
      save();
      current = {
        question: (numbered ? numbered[1] : qPrefix[1]).trim(),
        answer: "",
        alternatives: ""
      };
    } else if (current && !current.answer) {
      current.question += (current.question ? " " : "") + line;
    } else {
      save();
      current = { question: line, answer: "", alternatives: "" };
    }
  }

  save();
  return result;
}

export default function App() {
  const [players, setPlayers] = useState(() => makePlayers(25));
  const [questions, setQuestions] = useState(INITIAL_QUESTIONS);
  const [round, setRound] = useState(0);
  const [seconds, setSeconds] = useState(30);
  const [running, setRunning] = useState(false);
  const [hostStarting, setHostStarting] = useState(false);
  const [hostMuted, setHostMuted] = useState(false);
  const [hostEnergy, setHostEnergy] = useState("high");
  const commentaryAudioRef = useRef(null);
  const suspenseMusicRef = useRef(null);
  const commentaryBusyRef = useRef(false);
  const commentaryRecentRef = useRef([]);
  const secondsRef = useRef(seconds);
  const timerStartedAtRef = useRef(null);
  const timerEndHandledRef = useRef(false);
  const revealAnnouncedRef = useRef("");
  const endAnnouncementRef = useRef(Promise.resolve());
  secondsRef.current = seconds;

  // Original suspense soundtrack runs softly under the host during each 30-second round.
  useEffect(() => {
    if (!running || hostMuted) return;

    const music = new Audio("/suspense-bed.mp3");
    music.loop = true;
    music.volume = 0.13;
    suspenseMusicRef.current = music;

    music.play().catch(error => {
      console.warn("Suspense music could not autoplay:", error);
    });

    return () => {
      music.pause();
      music.currentTime = 0;
      if (suspenseMusicRef.current === music) {
        suspenseMusicRef.current = null;
      }
    };
  }, [running, hostMuted]);
  const displayGameId = "";
  const [screen, setScreen] = useState("welcome");
  const [rulesSeconds, setRulesSeconds] = useState(30);
  const [tvQuestions, setTvQuestions] = useState([]);
  const [tvRound, setTvRound] = useState(1);
  const [tvSeconds, setTvSeconds] = useState(30);
  const [tvTimerRunning, setTvTimerRunning] = useState(false);
  const [tvTimerStartedAt, setTvTimerStartedAt] = useState(null);
  const [tvTimerDuration, setTvTimerDuration] = useState(30);
  const [tvLeaderboard, setTvLeaderboard] = useState([]);
  const [tvAnswers, setTvAnswers] = useState([]);
  const [tvRevealUntil, setTvRevealUntil] = useState(null);
  const [tvRevealQuestion, setTvRevealQuestion] = useState(null);
  const [tvGameName, setTvGameName] = useState("SHAZAM TRIVIA");
  const [tvError, setTvError] = useState("");

  const [gameName, setGameName] = useState("Shazam Trivia");
  const [gameId, setGameId] = useState("");
  const [gameStatus, setGameStatus] = useState("");
  const [creatingGame, setCreatingGame] = useState(false);
  const [savingQuestions, setSavingQuestions] = useState(false);
  const [previousGames, setPreviousGames] = useState([]);
  const [loadingGames, setLoadingGames] = useState(false);
  const [loadingSelectedGame, setLoadingSelectedGame] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState("");
  const [scoresReady, setScoresReady] = useState(false);
  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");

  const [pasteText, setPasteText] = useState("");
  const [importedQuestions, setImportedQuestions] = useState([]);
  const [importError, setImportError] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [showImporter, setShowImporter] = useState(true);

  const questionCount = questions.length;
  const activePlayers = players.filter(p => p.name.trim() || p.phoneNumber.trim());
  const currentQuestion = questions[round] || {
    question: "",
    answer: "",
    alternatives: ""
  };

  const publishDisplayState = async (
    id,
    questionNumber = 1,
    timerDurationSeconds = 30,
    timerStartedAt = null,
    timerRunning = false,
    timerRemainingSeconds = timerDurationSeconds,
    answersRevealUntil = null
  ) => {
    if (!id) return;
    try {
      const response = await fetch("/api/display-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: id,
          questionNumber,
          timerDurationSeconds,
          timerStartedAt,
          timerRunning,
          timerRemainingSeconds,
          answersRevealUntil
        })
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        console.error("Could not update TV display:", result.message || result.details);
      }

      const roundResponse = await fetch("/api/set-current-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: id, questionNumber })
      });
      const roundResult = await roundResponse.json();
      if (!roundResponse.ok || !roundResult.success) {
        console.error("Could not update current game round:", roundResult.message || roundResult.details);
      }
    } catch (error) {
      console.error("Could not update TV display or current round:", error);
    }
  };

  const loadGameById = async id => {
    if (!id) return;
    setLoadingSelectedGame(true);
    setScoresReady(false);
    setGameStatus("");
    setImportError("");
    setImportMessage("");

    try {
      const response = await fetch(`/api/get-game?gameId=${encodeURIComponent(id)}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not load this game.");
      }

      const restoredQuestions = (result.questions || []).map(q => ({
        question: q.question_text || "",
        answer: q.correct_answer || "",
        alternatives: q.acceptable_alternatives || ""
      }));
      const scoreCount = restoredQuestions.length || 25;
      let savedScores = [];
      try {
        const scoreResponse = await fetch(`/api/save-scores?gameId=${encodeURIComponent(id)}`);
        const scoreResult = await scoreResponse.json();
        if (scoreResponse.ok && scoreResult.success) {
          savedScores = scoreResult.scores || [];
        }
      } catch (scoreError) {
        console.error("Could not restore saved scores:", scoreError);
      }

      const scoreLookup = new Map(
        savedScores.map(item => [`${item.playerId}:${item.questionNumber}`, item.score])
      );
      const restoredPlayers = makePlayers(scoreCount).map((player, index) => {
        const saved = (result.players || [])[index];
        if (!saved) return player;
        return {
          ...player,
          name: saved.name || "",
          phoneNumber: saved.phone_number || "",
          databaseId: saved.id,
          permanentPlayerId: saved.player_id,
          scores: Array.from({ length: scoreCount }, (_, questionIndex) =>
            scoreLookup.get(`${saved.id}:${questionIndex + 1}`) ?? ""
          )
        };
      });

      setGameId(result.game.id);
      setSelectedGameId(result.game.id);
      setGameName(result.game.name || "Shazam Trivia");
      setPlayers(restoredPlayers);
      setQuestions(restoredQuestions.length ? restoredQuestions : INITIAL_QUESTIONS);
      setScoresReady(true);
      setRound(0);
      setSeconds(30);
      setRunning(false);
      publishDisplayState(result.game.id, 1, 30, null, false, 30, null);
      window.localStorage.setItem("shazamTriviaGameId", result.game.id);
      setGameStatus(`Loaded “${result.game.name || "Untitled game"}” with ${restoredPlayers.filter(p => p.name).length} player(s).`);
      setRulesSeconds(30);
      setScreen("rules");
      if (restoredQuestions.length) {
        setImportMessage(`${restoredQuestions.length} saved questions restored.`);
      }
    } catch (error) {
      setGameStatus(`Could not load game: ${error.message}`);
    } finally {
      setLoadingSelectedGame(false);
    }
  };

  const loadPreviousGames = async () => {
    setLoadingGames(true);
    setGameStatus("");
    try {
      const response = await fetch("/api/list-games");
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not load previous games.");
      }
      setPreviousGames(result.games || []);
      if (!(result.games || []).length) {
        setGameStatus("No previous games found yet.");
      }
    } catch (error) {
      setGameStatus(`Could not retrieve previous games: ${error.message}`);
    } finally {
      setLoadingGames(false);
    }
  };

  useEffect(() => {
    loadPreviousGames();
  }, []);

  useEffect(() => {
    if (!gameId || !scoresReady) return;

    const timer = setTimeout(async () => {
      const scores = players
        .filter(player => player.databaseId)
        .flatMap(player => player.scores
          .map((score, index) => ({
            playerId: player.databaseId,
            questionNumber: index + 1,
            score
          }))
          .filter(item => item.score !== "" && item.score !== null && item.score !== undefined)
        );

      if (!scores.length) return;

      try {
        const response = await fetch("/api/save-scores", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameId, scores })
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          console.error("Scores were not saved:", result.message || result.details);
        }
      } catch (error) {
        console.error("Could not save scores:", error);
      }
    }, 700);

    return () => clearTimeout(timer);
  }, [players, gameId, scoresReady]);

  const refreshLeaderboard = async () => {
    if (!gameId) {
      setLeaderboard([]);
      return;
    }

    setLeaderboardLoading(true);
    try {
      const response = await fetch(`/api/get-leaderboard?gameId=${encodeURIComponent(gameId)}`);
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not load leaderboard.");
      }
      setLeaderboard(result.leaderboard || []);
      setLeaderboardError("");
    } catch (error) {
      setLeaderboardError(error.message || "Could not load leaderboard.");
    } finally {
      setLeaderboardLoading(false);
    }
  };

  useEffect(() => {
    if (!gameId || screen !== "leaderboard") return;
    refreshLeaderboard();
    const interval = setInterval(refreshLeaderboard, 3000);
    return () => clearInterval(interval);
  }, [gameId, screen]);

  const speakHostLine = async spokenText => {
    const response = await fetch("/api/host-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: spokenText })
    });
    if (!response.ok) throw new Error("Host speech could not be generated.");
    const audioUrl = URL.createObjectURL(await response.blob());
    try {
      const audio = new Audio(audioUrl);
      commentaryAudioRef.current = audio;
      await audio.play();
      await new Promise(resolve => { audio.onended = resolve; audio.onerror = resolve; });
    } finally {
      URL.revokeObjectURL(audioUrl);
      commentaryAudioRef.current = null;
    }
  };

  useEffect(() => {
    if (!running || !timerStartedAtRef.current) return;

    const updateTimer = () => {
      const elapsedMs = Date.now() - timerStartedAtRef.current;
      const remainingMs = Math.max(0, 30000 - elapsedMs);
      const remainingSeconds = Math.ceil(remainingMs / 1000);
      setSeconds(remainingSeconds);
      secondsRef.current = remainingSeconds;

      if (remainingMs <= 0 && !timerEndHandledRef.current) {
        timerEndHandledRef.current = true;
        setRunning(false);
        endAnnouncementRef.current = (async () => {
          try {
            await playEndBell();
            if (!hostMuted) await speakHostLine("TIME'S UP!");
          } catch (error) {
            console.error("End-of-round announcement failed:", error);
          }
        })();
        const revealUntil = new Date(Date.now() + 15000).toISOString();
        publishDisplayState(gameId, round + 1, 0, null, false, 0, revealUntil);
      }
    };

    updateTimer();
    const timer = setInterval(updateTimer, 100);
    return () => clearInterval(timer);
  }, [running, gameId, round, hostMuted]);

  useEffect(() => {
    const activeGameId = gameId || displayGameId;
    if (!activeGameId) return;

    let active = true;
    let pollCount = 0;

    const loadTvGame = async () => {
      try {
        const response = await fetch(`/api/get-game?gameId=${encodeURIComponent(activeGameId)}`);
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Could not load game.");
        if (!active) return;
        setTvQuestions((result.questions || []).map(q => q.question_text || ""));
        setTvGameName(result.game?.name || "ARE YOU AN ULLMAN?!");
      } catch (error) {
        if (active) setTvError(error.message || "Could not load game questions.");
      }
    };

    const pollDisplay = async () => {
      try {
        const response = await fetch(`/api/display-state?gameId=${encodeURIComponent(activeGameId)}`);
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "Could not load display state.");
        if (!active) return;
        const state = result.display;
        if (state) {
          const questionNumber = Math.max(1, Number(state.question_number) || 1);
          const isRunning = Boolean(state.timer_running);
          const startedAt = state.timer_started_at || null;
          const baseSeconds = Math.max(0, Number(state.timer_duration_seconds) || 30);
          setTvTimerDuration(baseSeconds);
          const remaining = Math.max(0, Number(state.timer_remaining_seconds ?? baseSeconds));
          const elapsed = isRunning && startedAt
            ? Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
            : 0;
          setTvRound(questionNumber);
          setTvTimerRunning(isRunning);
          setTvTimerStartedAt(startedAt);
          setTvSeconds(isRunning ? Math.max(0, baseSeconds - elapsed) : remaining);

          const revealUntil = state.answers_reveal_until || null;
          const revealActive = revealUntil && new Date(revealUntil).getTime() > Date.now();
          setTvRevealUntil(revealActive ? revealUntil : null);
          if (revealActive && tvRevealQuestion !== questionNumber) {
            const answerResponse = await fetch(`/api/get-answers?gameId=${encodeURIComponent(activeGameId)}&questionNumber=${questionNumber}`);
            const answerResult = await answerResponse.json();
            if (answerResponse.ok && answerResult.success && active) {
              setTvAnswers(answerResult.answers || []);
              setTvRevealQuestion(questionNumber);
            }
          } else if (!revealActive) {
            setTvAnswers([]);
            setTvRevealQuestion(null);
          }
        }
        setTvError("");

        pollCount += 1;
        if (pollCount % 3 === 0) {
          const boardResponse = await fetch(`/api/get-leaderboard?gameId=${encodeURIComponent(activeGameId)}`);
          const boardResult = await boardResponse.json();
          if (boardResponse.ok && boardResult.success && active) {
            setTvLeaderboard(boardResult.leaderboard || []);
          }
        }
      } catch (error) {
        if (active) setTvError(error.message || "Connection problem.");
      }
    };

    loadTvGame();
    pollDisplay();
    const interval = setInterval(pollDisplay, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [gameId, displayGameId]);

  // Live AI host commentary: reacts to the live answer feed throughout the countdown.
  useEffect(() => {
    if (!running || !gameId || hostMuted) return;

    let cancelled = false;
    let intervalId;
    const questionNumber = round + 1;

    const generateCommentary = async () => {
      if (cancelled || commentaryBusyRef.current || secondsRef.current <= 0) return;
      commentaryBusyRef.current = true;
      try {
        const answerResponse = await fetch(
          `/api/get-answers?gameId=${encodeURIComponent(gameId)}&questionNumber=${questionNumber}`
        );
        const answerResult = await answerResponse.json();
        if (!answerResponse.ok || !answerResult.success) {
          throw new Error(answerResult.message || "Could not get live answers.");
        }
        if (cancelled || secondsRef.current <= 0) return;

        // The commentary host receives submission status only, never the players' answer text.
        const answers = (answerResult.answers || []).map(item => ({
          playerName: item.playerName,
          submitted: Boolean(item.submitted)
        }));
        const response = await fetch("/api/host-speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "commentary",
            questionNumber,
            questionText: "Live family trivia round",
            answers,
            recentCommentary: commentaryRecentRef.current,
            energy: hostEnergy
          })
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.message || "AI commentary could not be generated.");
        }
        if (cancelled || secondsRef.current <= 0 || hostMuted) return;

        const spokenLine = response.headers.get("X-Host-Commentary");
        let decodedLine = "";
        if (spokenLine) {
          try {
            decodedLine = decodeURIComponent(spokenLine).trim();
          } catch {}
        }
        const normalizeLine = value => String(value || "")
          .toLowerCase()
          .replace(/[^a-z0-9 ]/g, "")
          .replace(/\s+/g, " ")
          .trim();
        if (!decodedLine || commentaryRecentRef.current.some(
          line => normalizeLine(line) === normalizeLine(decodedLine)
        )) {
          return;
        }
        commentaryRecentRef.current = [
          ...commentaryRecentRef.current,
          decodedLine
        ].slice(-12);
        const audioUrl = URL.createObjectURL(await response.blob());
        const audio = new Audio(audioUrl);
        commentaryAudioRef.current = audio;
        const music = suspenseMusicRef.current;
        if (music) music.volume = 0.055; // duck the bed under spoken host lines
        try {
          await audio.play();
          await new Promise(resolve => {
            audio.onended = resolve;
            audio.onerror = resolve;
          });
        } finally {
          if (music && suspenseMusicRef.current === music && running && !hostMuted) {
            music.volume = 0.13;
          }
          URL.revokeObjectURL(audioUrl);
          if (commentaryAudioRef.current === audio) commentaryAudioRef.current = null;
        }
      } catch (error) {
        if (!cancelled) console.error("Live host commentary error:", error);
      } finally {
        commentaryBusyRef.current = false;
      }
    };

    // First remark follows the question announcement; then check in frequently.
    const firstTimeout = setTimeout(generateCommentary, 3500);
    intervalId = setInterval(generateCommentary, 5600);

    return () => {
      cancelled = true;
      clearTimeout(firstTimeout);
      clearInterval(intervalId);
      if (commentaryAudioRef.current) {
        commentaryAudioRef.current.pause();
        commentaryAudioRef.current = null;
      }
      commentaryBusyRef.current = false;
    };
  }, [running, gameId, round, hostMuted, hostEnergy, questions, tvQuestions]);

  const updateQuestion = (field, value) => {
    setQuestions(old =>
      old.map((q, i) => i === round ? { ...q, [field]: value } : q)
    );
  };

  const updatePlayer = (playerId, field, value) => {
    setPlayers(old =>
      old.map(player =>
        player.id === playerId
          ? { ...player, [field]: value }
          : player
      )
    );
  };

  const updateScore = (playerId, index, value) => {
    setPlayers(old =>
      old.map(player =>
        player.id === playerId
          ? {
              ...player,
              scores: player.scores.map((score, i) =>
                i === index ? value : score
              )
            }
          : player
      )
    );
  };

  const changeRound = direction => {
    const nextRound = Math.max(0, Math.min(questionCount - 1, round + direction));
    setRunning(false);
    setRound(nextRound);
    setSeconds(30);
    // Moving to another question automatically plays its introduction and starts its timer.
    startTimer(nextRound);
  };

  // Three low, resonant "dung, dung, dung" strikes before the host speaks.
  const playStartBells = async () => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    const audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") await audioContext.resume();
    const baseTime = audioContext.currentTime;

    [0, 0.62, 1.24].forEach(startAt => {
      const strikeTime = baseTime + startAt;
      [174.61, 261.63, 349.23].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = index === 0 ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(frequency, strikeTime);
        gain.gain.setValueAtTime(0.0001, strikeTime);
        gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.34 : 0.13, strikeTime + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, strikeTime + 0.58);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(strikeTime);
        oscillator.stop(strikeTime + 0.62);
      });
    });

    await new Promise(resolve => setTimeout(resolve, 2050));
    await audioContext.close();
  };

  // Two dramatic bell strikes at the end of each 30-second round.
  const playEndBell = async () => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") await audioContext.resume();
    const baseTime = audioContext.currentTime;
    [0, 0.72].forEach((offset, strikeIndex) => {
      const strikeTime = baseTime + offset;
      [130.81, 196, 261.63, 392, 523.25].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = index < 2 ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(frequency, strikeTime);
        gain.gain.setValueAtTime(0.0001, strikeTime);
        gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.42 : 0.19, strikeTime + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, strikeTime + (strikeIndex ? 1.25 : 1.55));
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(strikeTime);
        oscillator.stop(strikeTime + 1.6);
      });
    });
    await new Promise(resolve => setTimeout(resolve, 2450));
    await audioContext.close();
  };

  // Dramatic spoken answer reveal after the countdown ends.
  useEffect(() => {
    if (running || seconds !== 0 || !gameId || hostMuted) return;

    const revealKey = `${gameId}:${round + 1}`;
    if (revealAnnouncedRef.current === revealKey) return;
    revealAnnouncedRef.current = revealKey;

    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        // Finish the bell and the short TIME'S UP announcement before the reveal.
        await endAnnouncementRef.current;
        if (cancelled) return;

        const answerResponse = await fetch(
          `/api/get-answers?gameId=${encodeURIComponent(gameId)}&questionNumber=${round + 1}`
        );
        const answerResult = await answerResponse.json();
        if (!answerResponse.ok || !answerResult.success) {
          throw new Error(answerResult.message || "Could not load reveal answers.");
        }
        if (cancelled) return;

        const correctAnswer = answerResult.correctAnswer;
        if (!correctAnswer) {
          console.warn("Correct answer is not available for this reveal.");
          return;
        }

        const answers = answerResult.answers || [];
        const correctPlayers = answers.filter(item => item.isCorrect).map(item => item.playerName);
        const noAnswerPlayers = answers.filter(item => !item.submitted).map(item => item.playerName);

        let leaderName = "";
        let leaderScore = null;
        try {
          const boardResponse = await fetch(`/api/get-leaderboard?gameId=${encodeURIComponent(gameId)}`);
          const boardResult = await boardResponse.json();
          const board = (boardResult.leaderboard || []).slice().sort(
            (a, b) => Number(b.totalScore || 0) - Number(a.totalScore || 0)
          );
          if (board.length) {
            leaderName = board[0].name || "";
            leaderScore = Number(board[0].totalScore || 0);
          }
        } catch (leaderboardError) {
          console.warn("Could not load leaderboard for host reveal:", leaderboardError);
        }

        if (cancelled || hostMuted) return;
        const speechResponse = await fetch("/api/host-speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "reveal",
            correctAnswer,
            correctPlayers,
            noAnswerPlayers,
            leaderName,
            leaderScore
          })
        });
        if (!speechResponse.ok) throw new Error("Host could not speak the answer reveal.");
        if (cancelled || hostMuted) return;

        const audioUrl = URL.createObjectURL(await speechResponse.blob());
        const audio = new Audio(audioUrl);
        commentaryAudioRef.current = audio;
        try {
          await audio.play();
          await new Promise(resolve => {
            audio.onended = resolve;
            audio.onerror = resolve;
          });
        } finally {
          URL.revokeObjectURL(audioUrl);
          if (commentaryAudioRef.current === audio) commentaryAudioRef.current = null;
        }
      } catch (error) {
        if (!cancelled) console.error("Answer reveal host error:", error);
      }
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [running, seconds, gameId, round, hostMuted]);

  const speakRoundIntroduction = async (questionIndex, onSpeechStart) => {
    const questionText = (questions[questionIndex]?.question || tvQuestions[questionIndex] || "").trim();
    const spokenText = questionText
      ? `Let's go! ${questionText}`
      : "Let's go! Get ready for the question!";

    const response = await fetch("/api/host-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: spokenText })
    });
    if (!response.ok) throw new Error(await response.text());

    const audioUrl = URL.createObjectURL(await response.blob());
    try {
      const audio = new Audio(audioUrl);
      audio.onplay = onSpeechStart;
      await audio.play();
      await new Promise(resolve => {
        audio.onended = resolve;
        audio.onerror = resolve;
      });
    } finally {
      URL.revokeObjectURL(audioUrl);
    }
  };

  const startTimer = async (questionIndex = round) => {
    if ((running && questionIndex === round) || hostStarting) return;
    setHostStarting(true);
    setRunning(false);
    setSeconds(30);
    publishDisplayState(gameId, questionIndex + 1, 30, null, false, 30, null);

    try {
      await playStartBells();
      await speakRoundIntroduction(questionIndex, () => {
        // Host and TV countdowns share this exact start timestamp.
        const startedAt = new Date().toISOString();
        timerStartedAtRef.current = Date.now();
        timerEndHandledRef.current = false;
        setSeconds(30);
        setRunning(true);
        publishDisplayState(gameId, questionIndex + 1, 30, startedAt, true, 30, null);
      });
    } catch (error) {
      console.error("AI host introduction could not play:", error);
      // Keep the round playable if speech generation or playback fails.
      if (!running) {
        const startedAt = new Date().toISOString();
        timerStartedAtRef.current = Date.now();
        timerEndHandledRef.current = false;
        setSeconds(30);
        setRunning(true);
        publishDisplayState(gameId, questionIndex + 1, 30, startedAt, true, 30, null);
      }
    } finally {
      setHostStarting(false);
    }
  };

  const pauseTimer = () => {
    setRunning(false);
    timerStartedAtRef.current = null;
    publishDisplayState(gameId, round + 1, 30, null, false, seconds, null);
  };

  const resetTimer = () => {
    setRunning(false);
    timerStartedAtRef.current = null;
    timerEndHandledRef.current = false;
    setSeconds(30);
    publishDisplayState(gameId, round + 1, 30, null, false, 30, null);
  };

  const loadQuestions = async list => {
    const valid = list.filter(q => q.question.trim() && q.answer.trim());

    if (!valid.length) {
      setImportError("No complete questions found. Each question needs a correct answer.");
      return;
    }

    if (!gameId) {
      setImportError("Create the game and register its players before saving questions.");
      return;
    }

    setSavingQuestions(true);
    setImportError("");
    setImportMessage("");

    try {
      const response = await fetch("/api/save-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, questions: valid })
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not save the questions.");
      }

      setRunning(false);
      setQuestions(valid);
      setPlayers(old =>
        old.map(player => ({
          ...player,
          scores: Array.from(
            { length: valid.length },
            (_, i) => player.scores[i] ?? ""
          )
        }))
      );
      setRound(0);
      setSeconds(30);
      publishDisplayState(gameId, 1, 30, null, false, 30, null);
      setImportedQuestions([]);
      setPasteText("");
      setImportError("");
      setImportMessage(`${result.count} questions saved to this game.`);
      setShowImporter(false);
    } catch (error) {
      setImportError(`Questions were not saved: ${error.message}`);
    } finally {
      setSavingQuestions(false);
    }
  };

  const previewPastedQuestions = () => {
    setImportError("");
    setImportMessage("");

    const parsed = parsePastedQuestions(pasteText);
    const incomplete = parsed.filter(q => !q.question || !q.answer);

    if (!parsed.length) {
      setImportError("Couldn't find any questions. Check the format below.");
      return;
    }

    if (incomplete.length) {
      setImportError(
        `${incomplete.length} question(s) are missing a question or answer.`
      );
      return;
    }

    setImportedQuestions(parsed);
  };

  const handleExcelUpload = async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportError("");
    setImportMessage("");
    setImportedQuestions([]);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: "",
        raw: false
      });

      const parsed = parseRows(rows);
      const incomplete = parsed.filter(q => !q.question || !q.answer);

      if (!parsed.length) {
        setImportError("No questions found in the first sheet.");
      } else if (incomplete.length) {
        setImportError(
          `${incomplete.length} row(s) are missing a question or answer.`
        );
      } else {
        setImportedQuestions(parsed);
      }
    } catch (error) {
      setImportError("We couldn't read that file. Please upload a valid Excel spreadsheet.");
    }

    event.target.value = "";
  };

  const downloadTemplate = () => {
    const rows = [
      ["Question", "Correct Answer", "Acceptable Alternatives"],
      ["What is the capital of France?", "Paris", "City of Paris"],
      ["How many days are in a week?", "7", "Seven"]
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Questions");
    XLSX.writeFile(workbook, "Shazam-Trivia-Questions-Template.xlsx");
  };

  const createGame = async () => {
    setGameStatus("");
    setImportError("");

    if (gameId) {
      setGameStatus("This game has already been created. Start a new game to create another one.");
      return;
    }
    if (activePlayers.length === 0) {
      setGameStatus("Enter at least one player's name and cell phone number.");
      return;
    }
    if (activePlayers.some(p => !p.name.trim() || !p.phoneNumber.trim())) {
      setGameStatus("Every player you add needs both a name and a cell phone number. Leave unused rows completely blank.");
      return;
    }
    const numbers = activePlayers.map(p => p.phoneNumber.replace(/[^\d+]/g, ""));
    if (new Set(numbers).size !== numbers.length) {
      setGameStatus("Every player must have a different phone number.");
      return;
    }

    const questionList = (importedQuestions.length ? importedQuestions : questions)
      .map(q => ({ question: String(q.question || "").trim(), answer: String(q.answer || "").trim(), alternatives: String(q.alternatives || "").trim() }))
      .filter(q => q.question && q.answer);
    if (!questionList.length) {
      setImportError("Add your questions first. Every question needs a correct answer.");
      return;
    }

    setCreatingGame(true);
    try {
      const response = await fetch("/api/create-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameName,
          players: activePlayers.map(p => ({ name: p.name.trim(), phone_number: p.phoneNumber.trim() })),
          questions: questionList
        })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.details || result.message || "Game creation failed.");

      const newGameId = result.game.id;
      setGameId(newGameId);
      window.localStorage.setItem("shazamTriviaGameId", newGameId);
      setPlayers(old => old.map(player => {
        const phone = player.phoneNumber.replace(/\D/g, "");
        const saved = result.players.find(p => String(p.phone_number || "").replace(/\D/g, "") === phone);
        return saved ? { ...player, databaseId: saved.id, permanentPlayerId: saved.player_id } : player;
      }));

      setQuestions(questionList);
      setImportedQuestions([]);
      setPasteText("");
      setRound(0);
      setSeconds(30);
      setRunning(false);
      setScoresReady(true);
      await publishDisplayState(newGameId, 1, 30, null, false, 30, null);
      setGameStatus(`Game created with ${result.players.length} players and ${result.questionCount || questionList.length} questions. Starting now!`);
      setRulesSeconds(30);
      setScreen("rules");
    } catch (error) {
      setGameStatus(`ERROR: ${error.message}`);
    } finally {
      setCreatingGame(false);
    }
  };

  const startNewGame = () => {
    if (!window.confirm("Start a new game? The current game will remain saved in Supabase.")) return;
    window.localStorage.removeItem("shazamTriviaGameId");
    setGameId("");
    setScoresReady(false);
    setSelectedGameId("");
    setGameStatus("New game setup. Enter the players for this game.");
    setPlayers(makePlayers(questionCount));
    setRound(0);
    setSeconds(30);
    setRunning(false);
    setScreen("setup");
  };

  const total = player =>
    player.scores.reduce((sum, score) => sum + (Number(score) || 0), 0);

  const formatTime = () =>
    `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
      seconds % 60
    ).padStart(2, "0")}`;

  const resetGame = () => {
    if (!window.confirm("Reset the local scoreboard and timer?")) return;
    setPlayers(old =>
      old.map(player => ({
        ...player,
        scores: Array(questionCount).fill("")
      }))
    );
    setRound(0);
    setSeconds(30);
    setRunning(false);
    publishDisplayState(gameId, 1, 30, null, false, 30, null);
  };


  useEffect(() => {
    if (screen !== "rules") return;
    setRulesSeconds(30);
    const started = Date.now();
    const interval = setInterval(() => {
      const remaining = Math.max(0, 30 - Math.floor((Date.now() - started) / 1000));
      setRulesSeconds(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        setScreen("display");
        startTimer(0);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [screen]);

  const tvQuestionText = tvQuestions[tvRound - 1] || currentQuestion.question || "Get ready for the next question!";
  useEffect(() => {
    if (!tvTimerRunning || !tvTimerStartedAt) return;
    const updateTvClock = () => {
      const elapsed = Date.now() - new Date(tvTimerStartedAt).getTime();
      const remaining = Math.max(0, tvTimerDuration * 1000 - elapsed);
      setTvSeconds(Math.ceil(remaining / 1000));
    };
    updateTvClock();
    const interval = setInterval(updateTvClock, 100);
    return () => clearInterval(interval);
  }, [tvTimerRunning, tvTimerStartedAt, tvTimerDuration]);

  const tvDisplayTime = `${String(Math.floor(tvSeconds / 60)).padStart(2, "0")}:${String(tvSeconds % 60).padStart(2, "0")}`;

  return (
    <div className="app">
      {screen === "welcome" && (
        <div style={{ minHeight: "75vh", display: "grid", placeItems: "center", padding: 20 }}>
          <div style={{ width: "min(100%, 950px)", textAlign: "center" }}>
            <div style={{ width: "100%", margin: "0 auto 8px", display: "flex", justifyContent: "center", alignItems: "center" }}>
              <img
                src="/Shazam-logo.png"
                alt="Shazam Trivia"
                style={{ display: "block", width: "100%", maxWidth: 1100, height: "auto", objectFit: "contain", filter: "drop-shadow(0 12px 22px rgba(0,0,0,0.45))" }}
              />
            </div>
            <p style={{ color: "#ffffff", fontSize: "clamp(16px, 2vw, 22px)", fontWeight: 700, textShadow: "0 2px 8px rgba(0,0,0,0.55)", marginBottom: 28 }}>Choose how you want to begin</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18 }}>
              <section style={{ background: "#102b49", border: "2px solid #294b70", borderRadius: 18, padding: 24, textAlign: "left" }}>
                <h2 style={{ color: "#f4c95d", marginTop: 0 }}>LOAD PREVIOUS GAME</h2>
                <p style={{ color: "#d5e1ee" }}>Continue with a game you already saved.</p>
                <button type="button" onClick={loadPreviousGames} disabled={loadingGames} style={{ width: "100%", padding: 12, marginBottom: 12 }}>{loadingGames ? "LOADING..." : "REFRESH SAVED GAMES"}</button>
                <select value={selectedGameId} onChange={e => setSelectedGameId(e.target.value)} style={{ width: "100%", padding: 12, borderRadius: 6, marginBottom: 12 }}>
                  <option value="">Choose a saved game...</option>
                  {previousGames.map(game => <option key={game.id} value={game.id}>{game.name || "Untitled game"} — {new Date(game.created_at).toLocaleString()}</option>)}
                </select>
                <button type="button" onClick={() => loadGameById(selectedGameId)} disabled={!selectedGameId || loadingSelectedGame} style={{ width: "100%", padding: 14, background: "#f4c95d", color: "#071629", fontWeight: 900 }}>{loadingSelectedGame ? "LOADING GAME..." : "LOAD GAME"}</button>
              </section>
              <section style={{ background: "#102b49", border: "2px solid #294b70", borderRadius: 18, padding: 24, textAlign: "left" }}>
                <h2 style={{ color: "#f4c95d", marginTop: 0 }}>CREATE NEW GAME</h2>
                <p style={{ color: "#d5e1ee" }}>Add your players and questions, then start the game in one step.</p>
                <button type="button" onClick={() => { setGameId(""); setScoresReady(false); setPlayers(makePlayers(questionCount)); setQuestions(INITIAL_QUESTIONS); setGameName("Shazam Trivia"); setGameStatus(""); setScreen("setup"); }} style={{ width: "100%", padding: 14, background: "#f4c95d", color: "#071629", fontWeight: 900 }}>CREATE A NEW GAME</button>
              </section>
            </div>
            {gameStatus && <p style={{ color: "#ffb5b5", marginTop: 16 }}>{gameStatus}</p>}
          </div>
        </div>
      )}

      {screen === "rules" && (
        <div style={{ minHeight: "75vh", display: "grid", placeItems: "center", padding: 20, textAlign: "center" }}>
          <div style={{ width: "min(100%, 900px)", background: "#102b49", border: "2px solid #f4c95d", borderRadius: 18, padding: "clamp(24px, 5vw, 60px)" }}>
            <div style={{ color: "#f4c95d", fontSize: 14, letterSpacing: 4, fontWeight: 900 }}>BEFORE WE BEGIN</div>
            <h1 style={{ fontSize: "clamp(30px, 5vw, 54px)", margin: "14px 0" }}>HOW TO PLAY</h1>
            <div style={{ background: "#071629", borderRadius: 12, overflow: "hidden", aspectRatio: "16 / 9", width: "100%" }}>
              <video
                src="/rules-video.mp4"
                autoPlay
                muted
                loop
                playsInline
                controls
                preload="auto"
                style={{ display: "block", width: "100%", height: "100%", objectFit: "contain", background: "#000" }}
                onError={event => console.error("Rules video failed to load:", event.currentTarget.error)}
              />
            </div>
            <p style={{ color: "#d5e1ee", fontSize: 18 }}>Starting the game in <strong style={{ color: "#f4c95d", fontSize: 28 }}>{rulesSeconds}</strong> seconds</p>
            <button type="button" onClick={() => { setScreen("display"); startTimer(0); }} style={{ padding: "12px 28px", background: "#f4c95d", color: "#071629", border: 0, borderRadius: 7, fontWeight: 900 }}>SKIP TO GAME</button>
          </div>
        </div>
      )}

      {screen === "display" && <>
      <header className="top-header">
        <div className="brand">
          <div className="brand-large">SHAZAM TRIVIA</div>
        </div>
      </header>

      <main style={{ background: "#071629", color: "white", padding: "clamp(12px, 2vw, 30px)", boxSizing: "border-box", fontFamily: "Arial, sans-serif", borderRadius: 16, marginBottom: 18 }}>
        <section style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "clamp(12px, 2vw, 28px)", alignItems: "stretch", background: "#102b49", border: "2px solid #294b70", borderRadius: 18, padding: "clamp(18px, 3vw, 38px)", marginBottom: 22 }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 0 }}>
            <div style={{ color: "#f4c95d", fontSize: "clamp(15px, 1.6vw, 23px)", fontWeight: 900, letterSpacing: 3, marginBottom: 16 }}>ROUND {tvRound} OF {tvQuestions.length || "—"}</div>
            <div style={{ fontSize: "clamp(28px, 4.5vw, 68px)", lineHeight: 1.12, fontWeight: 900, overflowWrap: "anywhere", minHeight: "1.2em" }}>{(tvTimerRunning || tvSeconds < 30 || (tvRevealUntil && new Date(tvRevealUntil).getTime() > Date.now())) ? tvQuestionText : "Get ready..."}</div>
          </div>
          <div style={{ minWidth: "clamp(110px, 17vw, 250px)", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "#071629", borderRadius: 14, padding: "16px 20px", border: `3px solid ${tvSeconds <= 10 ? "#ff5d5d" : "#f4c95d"}` }}>
            <div style={{ color: "#b8c9dc", fontSize: "clamp(12px, 1.2vw, 18px)", fontWeight: 800, letterSpacing: 3 }}>TIME</div>
            <div style={{ fontSize: "clamp(42px, 6vw, 88px)", lineHeight: 1.1, fontWeight: 1000, fontVariantNumeric: "tabular-nums", color: tvSeconds <= 10 ? "#ff6969" : "#ffffff" }}>{tvDisplayTime}</div>
            <div style={{ fontSize: 12, color: "#b8c9dc", letterSpacing: 2 }}>{tvTimerRunning && tvSeconds > 0 ? "COUNTDOWN" : tvSeconds === 0 ? "TIME'S UP" : "PAUSED"}</div>
          </div>
        </section>
        {tvRevealUntil && new Date(tvRevealUntil).getTime() > Date.now() && (
          <section style={{ background: "#102b49", borderRadius: 18, padding: "clamp(14px, 2vw, 26px)", border: "2px solid #f4c95d", marginBottom: 22 }}>
            <div style={{ textAlign: "center", color: "#f4c95d", fontSize: "clamp(22px, 3vw, 40px)", fontWeight: 1000, letterSpacing: 3, marginBottom: 18 }}>ANSWERS RECEIVED</div>
            {tvAnswers.length === 0 ? (
              <div style={{ textAlign: "center", color: "#b8c9dc", fontSize: 20 }}>No answers were submitted this round.</div>
            ) : (
              <div className="answer-reveal-grid" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "clamp(4px, 0.7vw, 10px)" }}>
                {tvAnswers.map(answer => (
                  <div key={answer.id} style={{ padding: "clamp(4px, 0.6vw, 9px)", borderRadius: 8, background: answer.isCorrect ? "#145c3b" : "#7a2929", border: `2px solid ${answer.isCorrect ? "#54d994" : "#ff7777"}` }}>
                    <div style={{ fontSize: "clamp(9px, 1.15vw, 16px)", fontWeight: 900 }}>{answer.playerName}</div>
                    <div style={{ fontSize: "clamp(8px, 1vw, 14px)", lineHeight: 1.12, marginTop: 3, overflowWrap: "anywhere", wordBreak: "break-word" }}>{answer.answer || "(No answer)"}</div>
                    <div style={{ fontSize: "clamp(7px, 0.75vw, 10px)", fontWeight: 900, letterSpacing: 1, marginTop: 3 }}>{answer.isCorrect ? "CORRECT" : "INCORRECT"}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {tvSeconds === 0 && !(tvRevealUntil && new Date(tvRevealUntil).getTime() > Date.now()) && (
        <section style={{ background: "#102b49", borderRadius: 18, padding: "clamp(14px, 2vw, 26px)", border: "1px solid #294b70" }}>
          <div style={{ textAlign: "center", color: "#f4c95d", fontSize: "clamp(20px, 2.6vw, 36px)", fontWeight: 900, letterSpacing: 3, marginBottom: 18 }}>LIVE LEADERBOARD</div>
          {tvError && <div style={{ textAlign: "center", color: "#ffb5b5", padding: 10 }}>{tvError}</div>}
          {tvLeaderboard.length === 0 && <div style={{ textAlign: "center", color: "#b8c9dc", padding: 12 }}>Scores will appear here as they are entered.</div>}
          <div className="leaderboard-grid" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "clamp(4px, 0.7vw, 10px)" }}>
            {[...tvLeaderboard].sort((a, b) => Number(b.totalScore || 0) - Number(a.totalScore || 0)).map((player, index) => (
              <div key={player.playerId} style={{ display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", alignItems: "center", gap: 4, padding: "clamp(4px, 0.6vw, 9px)", borderRadius: 10, background: index === 0 ? "#f4c95d" : "rgba(255,255,255,0.10)", color: index === 0 ? "#172b4d" : "white", fontWeight: 900 }}>
                <span style={{ fontSize: "clamp(9px, 1.1vw, 15px)", textAlign: "center" }}>{index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : `#${index + 1}`}</span>
                <span style={{ fontSize: "clamp(8px, 1vw, 14px)", overflowWrap: "anywhere", wordBreak: "break-word" }}>{player.name}</span>
                <span style={{ fontSize: "clamp(10px, 1.2vw, 16px)", fontVariantNumeric: "tabular-nums" }}>{player.totalScore}</span>
              </div>
            ))}
          </div>
        </section>
        )}
      </main>

      </>}

      {screen === "setup" && (
        <section className="host-panel setup-screen">
          <div className="host-title">GAME CONTROL CENTER</div>

          {/* GAME AND PLAYER REGISTRATION */}
          <div className="registration-box">
            <h3>STEP 1 — ADD PLAYERS</h3>

            <label>GAME NAME</label>
            <input
              className="question-input"
              value={gameName}
              onChange={e => setGameName(e.target.value)}
              placeholder="Enter game name"
              disabled={Boolean(gameId)}
            />


            <div className="registration-heading">
              <strong>PLAYERS (1–25)</strong>
              <span>Fill in only the players participating. Leave unused rows blank.</span>
            </div>

            <div className="player-registration-list">
              {players.map((player, index) => (
                <div className="player-registration-row" key={player.id}>
                  <span className="player-number">{index + 1}.</span>
                  <input
                    value={player.name}
                    onChange={e =>
                      updatePlayer(player.id, "name", e.target.value)
                    }
                    placeholder="Player name"
                    aria-label={`Player ${index + 1} name`}
                  />
                  <input
                    value={player.phoneNumber}
                    onChange={e =>
                      updatePlayer(player.id, "phoneNumber", e.target.value)
                    }
                    placeholder="Cell phone number"
                    type="tel"
                    aria-label={`Player ${index + 1} phone number`}
                  />
                </div>
              ))}
            </div>

          </div>

          {/* QUESTION IMPORTER */}
          <div style={styles.importBox}>
            <div style={styles.importHeading}>
              <strong>QUESTION BANK</strong>
              <span>{importedQuestions.length || questions.filter(q => q.question.trim() && q.answer.trim()).length} questions ready</span>
            </div>

            <button
              style={styles.secondaryButton}
              onClick={() => setShowImporter(v => !v)}
            >
              {showImporter ? "HIDE QUESTION IMPORTER" : "IMPORT / EDIT QUESTION BANK"}
            </button>

            {showImporter && (
              <>
                <p style={styles.helpText}>
                  STEP 2 — Add questions by uploading an Excel file or pasting your question list. Each question needs a correct answer. Alternatives are optional.
                </p>

                <div style={styles.importActions}>
                  <label style={styles.fileButton}>
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleExcelUpload}
                      style={{ display: "none" }}
                    />
                    UPLOAD EXCEL FILE
                  </label>

                  <button
                    style={styles.secondaryButton}
                    onClick={downloadTemplate}
                  >
                    DOWNLOAD EXCEL TEMPLATE
                  </button>
                </div>

                <textarea
                  value={pasteText}
                  onChange={e => setPasteText(e.target.value)}
                  placeholder={
                    "Paste all your questions here.\n\nYou can paste directly from Excel (columns: Question, Correct Answer, Acceptable Alternatives), or use:\n\n1. What is the capital of France?\nAnswer: Paris\n\n2. How many days are in a week?\nAnswer: 7"
                  }
                  style={styles.pasteArea}
                />

                <button
                  style={styles.primaryButton}
                  onClick={previewPastedQuestions}
                >
                  PREVIEW PASTED QUESTIONS
                </button>

                {importError && <div style={styles.error}>{importError}</div>}
                {importMessage && <div style={styles.success}>{importMessage}</div>}

                {importedQuestions.length > 0 && (
                  <div style={styles.preview}>
                    <strong>PREVIEW — {importedQuestions.length} QUESTIONS</strong>

                    <div style={styles.previewList}>
                      {importedQuestions.map((q, i) => (
                        <div key={i} style={styles.previewItem}>
                          <strong>{i + 1}. {q.question}</strong>
                          <div>Answer: {q.answer}</div>
                          {q.alternatives && (
                            <div>Also accepted: {q.alternatives}</div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div style={{ ...styles.success, marginTop: 10 }}>
                      {importedQuestions.length} questions are ready. They will be saved automatically when you press CREATE & START GAME below.
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="setup-final-step">
            <div className="round-indicator">STEP 3 — CREATE & START</div>
            <p style={{ color: "#d5e1ee", textAlign: "center", margin: "8px 0 14px" }}>Your players and question bank will be saved together, then the game will begin.</p>
            <button className="create-game-button setup-start-button" onClick={createGame} disabled={creatingGame || Boolean(gameId)}>
              {creatingGame ? "CREATING GAME & SAVING QUESTIONS..." : gameId ? "GAME CREATED" : "CREATE & START GAME"}
            </button>
            {gameStatus && <div className={gameId ? "registration-success" : "registration-error"}>{gameStatus}</div>}
            {gameId && <button type="button" className="create-game-button" onClick={startNewGame}>START A NEW GAME</button>}
          </div>
          <button type="button" onClick={() => setScreen("welcome")} style={{ width: "100%", marginTop: 8, padding: 10 }}>
            BACK TO WELCOME SCREEN
          </button>
        </section>
      )}

      {screen === "display" && (
        <div className="host-controls-bar" style={{ position: "fixed", bottom: 0, zIndex: 5, display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 7, padding: "9px 10px", marginTop: 12, background: "rgba(7,22,41,0.96)", border: "1px solid #294b70", borderRadius: 10 }}>
          <button onClick={() => changeRound(-1)} disabled={round === 0} style={{ padding: "7px 11px", fontSize: 11 }}>PREVIOUS</button>
          <button onClick={pauseTimer} disabled={!running} style={{ padding: "7px 11px", fontSize: 11 }}>PAUSE</button>
          <button onClick={() => setHostMuted(value => !value)} style={{ padding: "7px 11px", fontSize: 11 }}>{hostMuted ? "UNMUTE HOST" : "MUTE HOST"}</button>
          <button onClick={resetTimer} style={{ padding: "7px 11px", fontSize: 11 }}>RESET TIMER</button>
          <button onClick={() => changeRound(1)} disabled={round === questionCount - 1} style={{ padding: "7px 11px", fontSize: 11 }}>NEXT</button>
          <button onClick={resetGame} style={{ padding: "7px 11px", fontSize: 11 }}>RESET SCORES</button>
          <select value={hostEnergy} onChange={e => setHostEnergy(e.target.value)} aria-label="Host energy" style={{ padding: "7px 9px", fontSize: 11 }}>
            <option value="high">HIGH ENERGY</option>
            <option value="medium">MEDIUM ENERGY</option>
            <option value="maximum">MAXIMUM ENERGY</option>
          </select>
          <button onClick={() => setScreen("setup")} style={{ padding: "7px 11px", fontSize: 11 }}>GAME SETTINGS</button>
        </div>
      )}

    </div>
  );
}

const styles = {
  importBox: {
    background: "#f4f7fb",
    color: "#172b4d",
    border: "1px solid #cbd8e8",
    borderRadius: 10,
    padding: 14,
    margin: "12px 0 18px",
    textAlign: "left"
  },
  importHeading: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "center",
    marginBottom: 10
  },
  helpText: {
    fontSize: 13,
    lineHeight: 1.5,
    margin: "10px 0"
  },
  importActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10
  },
  fileButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#174a83",
    color: "white",
    padding: "10px 14px",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800
  },
  secondaryButton: {
    background: "#e1eaf5",
    color: "#173d68",
    border: "1px solid #a9bfd9",
    borderRadius: 6,
    padding: "10px 12px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800
  },
  primaryButton: {
    background: "#174a83",
    color: "white",
    border: 0,
    borderRadius: 6,
    padding: "11px 14px",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800,
    marginTop: 8
  },
  pasteArea: {
    width: "100%",
    minHeight: 145,
    boxSizing: "border-box",
    padding: 12,
    border: "1px solid #b8c8da",
    borderRadius: 6,
    font: "13px/1.5 Arial, sans-serif",
    resize: "vertical"
  },
  error: {
    color: "#a32121",
    background: "#ffeded",
    padding: 10,
    marginTop: 10,
    borderRadius: 5,
    fontSize: 13
  },
  success: {
    color: "#17613b",
    background: "#e7f7ed",
    padding: 10,
    marginTop: 10,
    borderRadius: 5,
    fontSize: 13
  },
  preview: {
    marginTop: 14,
    borderTop: "1px solid #cbd8e8",
    paddingTop: 12
  },
  previewList: {
    maxHeight: 220,
    overflowY: "auto",
    marginTop: 8,
    marginBottom: 8
  },
  previewItem: {
    padding: "8px 4px",
    borderBottom: "1px solid #d8e1eb",
    fontSize: 12,
    lineHeight: 1.5
  }
};
