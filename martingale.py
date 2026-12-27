import ctypes
import queue
import random
import threading
import tkinter as tk
from tkinter import messagebox, ttk

import matplotlib

matplotlib.use("TkAgg")
from matplotlib.backends.backend_tkagg import FigureCanvasTkAgg
from matplotlib.figure import Figure

PASS_LINE_WINS = 244
PASS_LINE_TOTAL = 495
PASS_LINE_WIN_RATE = PASS_LINE_WINS / PASS_LINE_TOTAL
PASS_LINE_HOUSE_EDGE = (1 - (2 * PASS_LINE_WIN_RATE - 1)) / 2

UI_REFRESH_MS = 100
MAX_PLOT_POINTS = 2500
BENCHMARK_RUNS = 1000

THEMES = {
    "light": {
        "bg": "#f4f5f7",
        "panel": "#ffffff",
        "card_bg": "#eef2f6",
        "text": "#1a1d21",
        "muted": "#5c6470",
        "border": "#cbd5e1",
        "entry_bg": "#ffffff",
        "notes_bg": "#fafafa",
        "accent": "#2563eb",
        "plot_line": "#1f77b4",
        "plot_ref": "#666666",
        "plot_grid": "#cbd5e1",
        "win_color": "#16a34a",
        "loss_color": "#dc2626",
    },
    "dark": {
        "bg": "#12151a",
        "panel": "#1b2028",
        "card_bg": "#11161d",
        "text": "#e6edf3",
        "muted": "#9da7b3",
        "border": "#30363d",
        "entry_bg": "#0d1117",
        "notes_bg": "#0d1117",
        "accent": "#3b82f6",
        "plot_line": "#58a6ff",
        "plot_ref": "#8b949e",
        "plot_grid": "#30363d",
        "win_color": "#2ea043",
        "loss_color": "#f85149",
    },
}


def enable_windows_dpi_awareness() -> None:
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


class CrapsMartingaleGUI:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Craps Pass Line - Martingale Simulator (Windows)")
        self.root.geometry("1260x880")
        self.root.minsize(1040, 720)

        self.dpi = self._get_effective_dpi()
        self.dark_mode = True

        self.session_max_pool = 0.0
        self.session_runs = 0
        self.above_start_notes: list[str] = []

        # Per-click run state (streaks reset on every click)
        self.starting_pool = 1000.0
        self.pool = 1000.0
        self.session_max_pool = self.pool
        self.base_bet = 10.0
        self.current_bet = 10.0
        self.games_played = 0
        self.total_wins = 0
        self.total_losses = 0
        self.current_win_streak = 0
        self.current_lose_streak = 0
        self.run_longest_win_streak = 0
        self.run_longest_lose_streak = 0
        self.history = [self.pool]
        self.outcomes: list[int] = []
        self.status_text = "Ready"

        # 1,000-run benchmark state
        self.avg_pool = 0.0
        self.avg_win_streak = 0.0
        self.avg_lose_streak = 0.0
        self.avg_games = 0.0
        self.avg_runs_done = 0
        self.avg_above_start = 0
        self.avg_below_start = 0
        self.avg_even_start = 0

        self.stop_event = threading.Event()
        self.active_threads: list[threading.Thread] = []
        self.state_lock = threading.Lock()
        self.event_queue: queue.Queue[dict] = queue.Queue()

        self.metric_cards: list[tuple[tk.Frame, tk.Label, tk.Label]] = []
        self.avg_cards: list[tuple[tk.Frame, tk.Label, tk.Label]] = []

        self._build_ui()
        self._apply_theme()
        self._update_labels()
        self._update_avg_cards()
        self._redraw_chart()
        self._poll_queue()
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _get_effective_dpi(self) -> float:
        try:
            raw = float(self.root.winfo_fpixels("1i"))
            return max(96.0, min(raw, 300.0))
        except Exception:
            return 96.0

    def _make_box(self, parent: tk.Widget, title: str, target_list: list) -> tk.Label:
        card = tk.Frame(parent, padx=10, pady=7, highlightthickness=1)
        lbl_title = tk.Label(card, text=title, font=("Segoe UI", 8, "bold"))
        lbl_title.pack(anchor="w")
        lbl_val = tk.Label(card, text="--", font=("Segoe UI", 12, "bold"))
        lbl_val.pack(anchor="w", pady=(2, 0))
        target_list.append((card, lbl_title, lbl_val))
        return lbl_val

    def _build_ui(self) -> None:
        self.style = ttk.Style(self.root)
        try:
            self.style.theme_use("clam")
        except tk.TclError:
            pass

        controls = ttk.LabelFrame(self.root, text="Controls", padding=10)
        controls.pack(fill=tk.X, padx=10, pady=(8, 6))

        ttk.Label(controls, text="Starting Pool ($):").grid(row=0, column=0, sticky=tk.W, padx=(0, 4))
        self.pool_var = tk.StringVar(value="1000")
        ttk.Entry(controls, textvariable=self.pool_var, width=11).grid(row=0, column=1, padx=(0, 10))

        ttk.Label(controls, text="Base Bet ($):").grid(row=0, column=2, sticky=tk.W, padx=(0, 4))
        self.bet_var = tk.StringVar(value="10")
        ttk.Entry(controls, textvariable=self.bet_var, width=10).grid(row=0, column=3, padx=(0, 10))

        ttk.Label(controls, text="Delay (ms):").grid(row=0, column=4, sticky=tk.W, padx=(0, 4))
        self.delay_var = tk.StringVar(value="0")
        ttk.Entry(controls, textvariable=self.delay_var, width=7).grid(row=0, column=5, padx=(0, 12))

        self.bet_btn = ttk.Button(controls, text="Bet (Infinite)", command=self.bet_infinite)
        self.bet_btn.grid(row=0, column=6, padx=3)

        self.avg1k_btn = ttk.Button(controls, text="Avg 1,000 Runs", command=self.start_avg_1000)
        self.avg1k_btn.grid(row=0, column=7, padx=3)

        self.stop_btn = ttk.Button(controls, text="Stop", command=self.stop_sim)
        self.stop_btn.grid(row=0, column=8, padx=3)

        self.theme_btn = ttk.Button(controls, text="Light Mode", command=self.toggle_theme)
        self.theme_btn.grid(row=0, column=9, padx=(12, 0))

        self.lbl_status = ttk.Label(controls, text="Status: Ready")
        self.lbl_status.grid(row=1, column=0, columnspan=6, sticky=tk.W, pady=(7, 0))

        self.lbl_meta = ttk.Label(
            controls,
            text=f"Pass Line Win Rate: {PASS_LINE_WIN_RATE * 100:.2f}% | House Edge: {PASS_LINE_HOUSE_EDGE * 100:.2f}%",
        )
        self.lbl_meta.grid(row=1, column=6, columnspan=4, sticky=tk.E, pady=(7, 0))

        live_frame = ttk.LabelFrame(self.root, text="Live Telemetry (Current Run)", padding=8)
        live_frame.pack(fill=tk.X, padx=10, pady=(0, 6))

        live_grid = tk.Frame(live_frame)
        live_grid.pack(fill=tk.X)
        for col in range(8):
            live_grid.columnconfigure(col, weight=1, uniform="live")

        self.val_pool = self._make_box(live_grid, "CURRENT POOL", self.metric_cards)
        self.val_max_pool = self._make_box(live_grid, "SESSION MAX POOL", self.metric_cards)
        self.val_next_bet = self._make_box(live_grid, "NEXT BET", self.metric_cards)
        self.val_games = self._make_box(live_grid, "GAMES PLAYED", self.metric_cards)
        self.val_win_streak = self._make_box(live_grid, "RUN LONGEST WIN", self.metric_cards)
        self.val_lose_streak = self._make_box(live_grid, "RUN LONGEST LOSE", self.metric_cards)
        self.val_wl = self._make_box(live_grid, "WINS / LOSSES", self.metric_cards)
        self.val_net = self._make_box(live_grid, "NET / FINAL", self.metric_cards)

        for idx, (card, _, _) in enumerate(self.metric_cards):
            card.grid(row=0, column=idx, sticky="nsew", padx=3, pady=2)

        avg_frame = ttk.LabelFrame(self.root, text="1,000-Run Averages & Outcomes", padding=8)
        avg_frame.pack(fill=tk.X, padx=10, pady=(0, 6))

        avg_grid = tk.Frame(avg_frame)
        avg_grid.pack(fill=tk.X)
        for col in range(6):
            avg_grid.columnconfigure(col, weight=1, uniform="avg")

        self.avg_val_runs = self._make_box(avg_grid, "RUNS COMPLETED", self.avg_cards)
        self.avg_val_pool = self._make_box(avg_grid, "AVG FINAL POOL", self.avg_cards)
        self.avg_val_win = self._make_box(avg_grid, "AVG WIN STREAK", self.avg_cards)
        self.avg_val_lose = self._make_box(avg_grid, "AVG LOSE STREAK", self.avg_cards)
        self.avg_val_games = self._make_box(avg_grid, "AVG GAMES PLAYED", self.avg_cards)
        self.avg_val_ab = self._make_box(avg_grid, "ABOVE / BELOW START", self.avg_cards)

        for idx, (card, _, _) in enumerate(self.avg_cards):
            card.grid(row=0, column=idx, sticky="nsew", padx=3, pady=2)

        body = tk.Frame(self.root)
        body.pack(fill=tk.BOTH, expand=True, padx=10, pady=(0, 10))
        body.columnconfigure(0, weight=4)
        body.columnconfigure(1, weight=1, minsize=270)
        body.rowconfigure(0, weight=1)

        chart_frame = ttk.LabelFrame(body, text="Bankroll & Win/Loss Strip", padding=6)
        chart_frame.grid(row=0, column=0, sticky="nsew", padx=(0, 6))

        self.figure = Figure(figsize=(8.5, 5.2), dpi=self.dpi)
        gs = self.figure.add_gridspec(2, 1, height_ratios=[4.3, 1.0], hspace=0.14)
        self.ax_pool = self.figure.add_subplot(gs[0])
        self.ax_wl = self.figure.add_subplot(gs[1], sharex=self.ax_pool)
        self.canvas = FigureCanvasTkAgg(self.figure, master=chart_frame)
        self.canvas.get_tk_widget().pack(fill=tk.BOTH, expand=True)

        notes_frame = ttk.LabelFrame(body, text="Notes (Ended Above Start)", padding=6)
        notes_frame.grid(row=0, column=1, sticky="nsew")

        self.notes_box = tk.Text(
            notes_frame, state="disabled", wrap=tk.WORD, relief=tk.FLAT, borderwidth=1, font=("Consolas", 9)
        )
        self.notes_box.pack(fill=tk.BOTH, expand=True)

    def toggle_theme(self) -> None:
        self.dark_mode = not self.dark_mode
        self._apply_theme()
        self._update_labels()
        self._update_avg_cards()
        self._redraw_chart()

    def _apply_theme(self) -> None:
        t = THEMES["dark" if self.dark_mode else "light"]
        self.theme_btn.config(text="Light Mode" if self.dark_mode else "Dark Mode")

        self.root.configure(bg=t["bg"])
        self.style.configure(".", background=t["bg"], foreground=t["text"], bordercolor=t["border"])
        self.style.configure("TFrame", background=t["bg"])
        self.style.configure("TLabelframe", background=t["panel"], bordercolor=t["border"])
        self.style.configure("TLabelframe.Label", background=t["panel"], foreground=t["text"])
        self.style.configure("TLabel", background=t["panel"], foreground=t["text"])
        self.style.configure(
            "TEntry",
            fieldbackground=t["entry_bg"],
            foreground=t["text"],
            insertcolor=t["text"],
            bordercolor=t["border"],
        )
        self.style.configure("TButton", background=t["panel"], foreground=t["text"], bordercolor=t["border"])
        self.style.map("TButton", background=[("active", t["accent"])], foreground=[("active", "#ffffff")])

        for card, title_lbl, val_lbl in [*self.metric_cards, *self.avg_cards]:
            card.configure(bg=t["card_bg"], highlightbackground=t["border"], highlightcolor=t["border"])
            title_lbl.configure(bg=t["card_bg"], fg=t["muted"])
            val_lbl.configure(bg=t["card_bg"], fg=t["text"])

        self.notes_box.configure(
            bg=t["notes_bg"],
            fg=t["text"],
            insertbackground=t["text"],
            highlightbackground=t["border"],
            highlightcolor=t["accent"],
        )

        self.figure.patch.set_facecolor(t["panel"])
        self.ax_pool.set_facecolor(t["entry_bg"])
        self.ax_wl.set_facecolor(t["entry_bg"])

    def _parse_inputs(self) -> tuple[float, float, float] | None:
        try:
            pool = float(self.pool_var.get())
            base_bet = float(self.bet_var.get())
            delay_ms = float(self.delay_var.get())
            if pool <= 0 or base_bet <= 0 or delay_ms < 0:
                raise ValueError
            return pool, base_bet, delay_ms
        except ValueError:
            messagebox.showerror("Invalid Input", "Pool and base bet must be > 0; delay must be >= 0.")
            return None

    def bet_infinite(self) -> None:
        parsed = self._parse_inputs()
        if parsed is None:
            return
        pool, base_bet, delay_ms = parsed
        if pool < base_bet:
            return

        with self.state_lock:
            self.session_runs += 1
            run_id = self.session_runs
            self.starting_pool = pool
            self.pool = pool
            self.session_max_pool = max(self.session_max_pool, pool)
            self.base_bet = base_bet
            self.current_bet = base_bet
            self.games_played = 0
            self.total_wins = 0
            self.total_losses = 0
            self.current_win_streak = 0
            self.current_lose_streak = 0
            self.run_longest_win_streak = 0
            self.run_longest_lose_streak = 0
            self.history = [self.pool]
            self.outcomes = []
            self.stop_event.clear()
            self.status_text = f"Run #{run_id} running infinitely..."

        self._update_labels()
        self._redraw_chart()

        worker = threading.Thread(
            target=self._run_infinite_worker,
            args=(run_id, pool, base_bet, delay_ms / 1000.0),
            daemon=True,
        )
        self.active_threads = [t for t in self.active_threads if t.is_alive()]
        self.active_threads.append(worker)
        worker.start()

    def _run_infinite_worker(self, run_id: int, start_pool: float, base_bet: float, delay_sec: float) -> None:
        pool = start_pool
        max_pool = start_pool
        current_bet = base_bet
        games = 0
        wins = 0
        losses = 0
        win_streak = 0
        lose_streak = 0
        max_win = 0
        max_lose = 0
        history = [pool]
        outcomes: list[int] = []
        end_reason = "Stopped"

        while not self.stop_event.is_set():
            if current_bet <= 0 or pool < current_bet:
                end_reason = f"Insufficient pool (${pool:,.2f} < ${current_bet:,.2f})"
                break

            wager = current_bet
            games += 1

            if random.random() < PASS_LINE_WIN_RATE:
                pool += wager
                wins += 1
                outcomes.append(1)
                if pool > max_pool:
                    max_pool = pool
                win_streak += 1
                lose_streak = 0
                if win_streak > max_win:
                    max_win = win_streak
                current_bet = base_bet
            else:
                pool -= wager
                losses += 1
                outcomes.append(-1)
                lose_streak += 1
                win_streak = 0
                if lose_streak > max_lose:
                    max_lose = lose_streak
                current_bet = wager * 2

            history.append(pool)

            if games % 250 == 0:
                with self.state_lock:
                    if self.session_runs == run_id:
                        self.pool = pool
                        self.current_bet = current_bet
                        self.games_played = games
                        self.total_wins = wins
                        self.total_losses = losses
                        self.current_win_streak = win_streak
                        self.current_lose_streak = lose_streak
                        self.run_longest_win_streak = max_win
                        self.run_longest_lose_streak = max_lose
                        self.history = history
                        self.outcomes = outcomes
                        self.session_max_pool = max(self.session_max_pool, max_pool)

            if delay_sec > 0 and self.stop_event.wait(delay_sec):
                end_reason = "Stopped"
                break

        self.event_queue.put(
            {
                "type": "infinite_done",
                "run_id": run_id,
                "start_pool": start_pool,
                "pool": pool,
                "max_pool": max_pool,
                "current_bet": current_bet,
                "games": games,
                "wins": wins,
                "losses": losses,
                "win_streak": win_streak,
                "lose_streak": lose_streak,
                "max_win": max_win,
                "max_lose": max_lose,
                "history": history,
                "outcomes": outcomes,
                "reason": end_reason,
            }
        )

    def start_avg_1000(self) -> None:
        parsed = self._parse_inputs()
        if parsed is None:
            return
        pool, base_bet, _ = parsed
        if pool < base_bet:
            return

        with self.state_lock:
            self.stop_event.clear()
            self.status_text = f"Running {BENCHMARK_RUNS:,} Martingale simulations for averages..."
        self._update_labels()

        worker = threading.Thread(target=self._run_avg_1000_worker, args=(pool, base_bet), daemon=True)
        self.active_threads = [t for t in self.active_threads if t.is_alive()]
        self.active_threads.append(worker)
        worker.start()

    def _run_avg_1000_worker(self, start_pool: float, base_bet: float) -> None:
        sum_pool = 0.0
        sum_max_win = 0
        sum_max_lose = 0
        sum_games = 0
        peak_pool = start_pool
        above_start = 0
        below_start = 0
        even_start = 0
        completed = 0

        for i in range(BENCHMARK_RUNS):
            if self.stop_event.is_set():
                break

            pool = start_pool
            max_pool = start_pool
            bet = base_bet
            games = 0
            win_s = 0
            lose_s = 0
            max_w = 0
            max_l = 0

            while bet > 0 and pool >= bet:
                games += 1
                if random.random() < PASS_LINE_WIN_RATE:
                    pool += bet
                    if pool > max_pool:
                        max_pool = pool
                    win_s += 1
                    lose_s = 0
                    if win_s > max_w:
                        max_w = win_s
                    bet = base_bet
                else:
                    pool -= bet
                    lose_s += 1
                    win_s = 0
                    if lose_s > max_l:
                        max_l = lose_s
                    bet *= 2

            completed += 1
            sum_pool += pool
            sum_max_win += max_w
            sum_max_lose += max_l
            sum_games += games
            if max_pool > peak_pool:
                peak_pool = max_pool
            if pool > start_pool:
                above_start += 1
            elif pool < start_pool:
                below_start += 1
            else:
                even_start += 1

            if (i + 1) % 100 == 0:
                self.event_queue.put(
                    {
                        "type": "avg_progress",
                        "completed": completed,
                        "avg_pool": sum_pool / completed,
                        "avg_win": sum_max_win / completed,
                        "avg_lose": sum_max_lose / completed,
                        "avg_games": sum_games / completed,
                        "peak_pool": peak_pool,
                        "above_start": above_start,
                        "below_start": below_start,
                        "even_start": even_start,
                        "start_pool": start_pool,
                    }
                )

        self.event_queue.put(
            {
                "type": "avg_done",
                "completed": completed,
                "avg_pool": (sum_pool / completed) if completed else 0.0,
                "avg_win": (sum_max_win / completed) if completed else 0.0,
                "avg_lose": (sum_max_lose / completed) if completed else 0.0,
                "avg_games": (sum_games / completed) if completed else 0.0,
                "peak_pool": peak_pool,
                "above_start": above_start,
                "below_start": below_start,
                "even_start": even_start,
                "start_pool": start_pool,
            }
        )

    def stop_sim(self) -> None:
        self.stop_event.set()
        self.status_text = "Stopping..."
        self._update_labels()

    def _poll_queue(self) -> None:
        updated = False
        while not self.event_queue.empty():
            payload = self.event_queue.get_nowait()
            updated = True
            kind = payload["type"]

            if kind == "infinite_done":
                with self.state_lock:
                    self.session_max_pool = max(self.session_max_pool, payload["max_pool"])

                    if payload["run_id"] == self.session_runs:
                        self.starting_pool = payload["start_pool"]
                        self.pool = payload["pool"]
                        self.current_bet = payload["current_bet"]
                        self.games_played = payload["games"]
                        self.total_wins = payload["wins"]
                        self.total_losses = payload["losses"]
                        self.current_win_streak = payload["win_streak"]
                        self.current_lose_streak = payload["lose_streak"]
                        self.run_longest_win_streak = payload["max_win"]
                        self.run_longest_lose_streak = payload["max_lose"]
                        self.history = payload["history"]
                        self.outcomes = payload["outcomes"]
                        self.status_text = f"Run #{payload['run_id']} ended: {payload['reason']}"

                    if payload["pool"] > payload["start_pool"]:
                        diff = payload["pool"] - payload["start_pool"]
                        note = (
                            f"Run #{payload['run_id']}: +${diff:,.2f} (${payload['pool']:,.2f} vs "
                            f"${payload['start_pool']:,.2f}, peak ${payload['max_pool']:,.2f}) | "
                            f"{payload['games']:,}g | W/L {payload['max_win']}/{payload['max_lose']}"
                        )
                        self.above_start_notes.append(note)
                        self._append_note(note)

            elif kind in ("avg_progress", "avg_done"):
                with self.state_lock:
                    self.avg_runs_done = payload["completed"]
                    self.avg_pool = payload["avg_pool"]
                    self.avg_win_streak = payload["avg_win"]
                    self.avg_lose_streak = payload["avg_lose"]
                    self.avg_games = payload["avg_games"]
                    self.avg_above_start = payload["above_start"]
                    self.avg_below_start = payload["below_start"]
                    self.avg_even_start = payload["even_start"]
                    self.session_max_pool = max(self.session_max_pool, payload["peak_pool"])

                    if kind == "avg_done":
                        self.status_text = (
                            f"Avg benchmark done ({payload['completed']:,} runs: "
                            f"{payload['above_start']} above / {payload['below_start']} below ${payload['start_pool']:,.2f})"
                        )
                        if payload["avg_pool"] > payload["start_pool"]:
                            note = (
                                f"1k Avg: +${payload['avg_pool'] - payload['start_pool']:,.2f} "
                                f"(${payload['avg_pool']:,.2f} vs ${payload['start_pool']:,.2f})"
                            )
                            self.above_start_notes.append(note)
                            self._append_note(note)

        if updated or any(t.is_alive() for t in self.active_threads):
            self._update_labels()
            self._update_avg_cards()
            self._redraw_chart()

        self.root.after(UI_REFRESH_MS, self._poll_queue)

    def _append_note(self, text: str) -> None:
        self.notes_box.configure(state="normal")
        self.notes_box.insert(tk.END, text + "\n")
        self.notes_box.see(tk.END)
        self.notes_box.configure(state="disabled")

    def _update_labels(self) -> None:
        t = THEMES["dark" if self.dark_mode else "light"]
        with self.state_lock:
            pool = self.pool
            max_pool = self.session_max_pool
            start_pool = self.starting_pool
            next_bet = self.current_bet
            games = self.games_played
            wins = self.total_wins
            losses = self.total_losses
            run_max_w = self.run_longest_win_streak
            run_max_l = self.run_longest_lose_streak
            status = self.status_text

        net = pool - start_pool
        sign = "+" if net >= 0 else "-"
        net_color = t["win_color"] if net > 0 else (t["loss_color"] if net < 0 else t["text"])

        self.val_pool.config(text=f"${pool:,.2f}")
        self.val_max_pool.config(text=f"${max_pool:,.2f}")
        self.val_next_bet.config(text=f"${next_bet:,.2f}")
        self.val_games.config(text=f"{games:,}")
        self.val_win_streak.config(text=f"{run_max_w}", fg=t["win_color"])
        self.val_lose_streak.config(text=f"{run_max_l}", fg=t["loss_color"])
        self.val_wl.config(text=f"{wins:,} / {losses:,}")
        self.val_net.config(text=f"{sign}${abs(net):,.2f}", fg=net_color)
        self.lbl_status.config(text=f"Status: {status}")

    def _update_avg_cards(self) -> None:
        t = THEMES["dark" if self.dark_mode else "light"]
        with self.state_lock:
            runs = self.avg_runs_done
            avg_pool = self.avg_pool
            avg_w = self.avg_win_streak
            avg_l = self.avg_lose_streak
            avg_g = self.avg_games
            above = self.avg_above_start
            below = self.avg_below_start

        self.avg_val_runs.config(text=f"{runs:,} / {BENCHMARK_RUNS:,}")
        self.avg_val_pool.config(text=f"${avg_pool:,.2f}" if runs else "--")
        self.avg_val_win.config(text=f"{avg_w:.2f}" if runs else "--")
        self.avg_val_lose.config(text=f"{avg_l:.2f}" if runs else "--")
        self.avg_val_games.config(text=f"{avg_g:,.1f}" if runs else "--")
        if runs:
            self.avg_val_ab.config(text=f"{above:,} / {below:,}", fg=t["win_color"] if above > below else t["loss_color"])
        else:
            self.avg_val_ab.config(text="--", fg=t["text"])

    def _redraw_chart(self) -> None:
        t = THEMES["dark" if self.dark_mode else "light"]
        with self.state_lock:
            data = list(self.history)
            outcomes = list(self.outcomes)
            start_pool = self.starting_pool

        self.ax_pool.clear()
        self.ax_wl.clear()
        self.figure.set_dpi(self.dpi)
        self.figure.patch.set_facecolor(t["panel"])
        self.ax_pool.set_facecolor(t["entry_bg"])
        self.ax_wl.set_facecolor(t["entry_bg"])

        step = max(1, len(data) // MAX_PLOT_POINTS)
        sampled = data[::step]
        if sampled[-1] != data[-1]:
            sampled = [*sampled, data[-1]]
        x = [i * step for i in range(len(sampled) - 1)] + [len(data) - 1]

        self.ax_pool.plot(x, sampled, linewidth=1.8, color=t["plot_line"], label="Pool Balance")
        self.ax_pool.axhline(start_pool, linestyle="--", linewidth=1, color=t["plot_ref"], label="Starting Pool")
        self.ax_pool.set_ylabel("Balance ($)", color=t["muted"])
        self.ax_pool.tick_params(colors=t["muted"], labelbottom=False)
        for spine in self.ax_pool.spines.values():
            spine.set_color(t["border"])
        self.ax_pool.grid(True, alpha=0.35, color=t["plot_grid"])
        legend = self.ax_pool.legend(loc="upper left", facecolor=t["panel"], edgecolor=t["border"])
        for text in legend.get_texts():
            text.set_color(t["text"])

        if outcomes:
            wl_step = max(1, len(outcomes) // MAX_PLOT_POINTS)
            wl_idx = list(range(0, len(outcomes), wl_step))
            wl_vals = [outcomes[i] for i in wl_idx]
            colors = [t["win_color"] if v > 0 else t["loss_color"] for v in wl_vals]
            self.ax_wl.bar(wl_idx, wl_vals, width=max(1.0, float(wl_step)), color=colors, edgecolor="none")
            self.ax_wl.axhline(0, linewidth=0.8, color=t["border"])

        self.ax_wl.set_yticks([-1, 1])
        self.ax_wl.set_yticklabels(["Loss", "Win"])
        self.ax_wl.set_xlabel("Games Played", color=t["muted"])
        self.ax_wl.tick_params(colors=t["muted"])
        for spine in self.ax_wl.spines.values():
            spine.set_color(t["border"])
        self.ax_wl.grid(True, axis="x", alpha=0.25, color=t["plot_grid"])

        self.figure.subplots_adjust(left=0.08, right=0.98, top=0.95, bottom=0.11)
        self.canvas.draw_idle()

    def _on_close(self) -> None:
        self.stop_event.set()
        for t in self.active_threads:
            if t.is_alive():
                t.join(timeout=0.5)
        self.root.destroy()


if __name__ == "__main__":
    enable_windows_dpi_awareness()
    root = tk.Tk()
    app = CrapsMartingaleGUI(root)
    root.mainloop()