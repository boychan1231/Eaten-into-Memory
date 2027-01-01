// locales/en-US.js - English Language Pack
(function () {
    window.I18N_LOCALES = window.I18N_LOCALES || {};
    window.I18N_LOCALES['en-US'] = {
        lang_name: 'English',
        roles: {
            demon: 'Time Demon',
            sin: 'Time Sin',
            scz: 'Cursed One',
            hour: 'Hour Hand',
            min: 'Minute Hand',
            sec: 'Second Hand',
            young_demon: 'Young Demon',
            angel: 'Angel',
            pure: 'Pure Bidder'
        },
        age_groups: {
            child: 'Child',
            youth: 'Youth',
            adult: 'Adult',
            middle: 'Middle-aged',
            death: 'Death'
        },
        ui: {
            drawers: {
                evolution: 'Abilities & Evolution',
                log: 'Game Log',
                players: 'Characters',
                scores: 'Scores',
                players_scores: 'Players & Standings',
                played_cards: 'Current Round',
                history: 'Minute History',
                played_scores: 'Played & Scores',
                size_reset: 'Reset to default size',
                resize_grip: 'Drag to resize (Double click to reset)'
            },
            mobile_bar: {
                played: 'This Turn',
                scores: 'Scores',
                log: 'Log',
                players: 'Roles',
                evo: 'Skills'
            },
            log_modal: {
                title: 'Game Log',
                scroll_bottom: 'Jump to Latest',
                hint: 'Press ESC or click top-right close button to exit'
            },
            touch_preview: {
                tier_low: 'Low Safe',
                tier_mid: 'Mid Core',
                tier_high: 'High Ace',
                tap_again_hint: 'Tap card, clock, or swipe up'
            },
            buttons: {
                confirm_move: 'Confirm Play',
                select_card_first: 'Select a Card',
                select_two_cards: 'Select 2 Cards',
                next_round: 'Next Round',
                next_round_countdown: 'Next Round ({sec}s)',
                next_round_skip: 'Next Round (Skip Ability)',
                fast_forward_round: 'Fast-Forward to End',
                cancel_fast_forward: 'Cancel Fast-Forward',
                fast_forwarding: 'Fast-Forwarding...',
                wait_minute_hand: 'Choose whether to use Minute Hand move...',
                wait_angel_protect: 'Choose whether to use Angel Guardian (1 MP + 1 GP)...',
                wait_angel_flight: 'Choose target position for Angel Flight...',
                wait_cursed_protect: 'Choose whether to spend Shield to guard 0-GP Time Demon on locked precious spot...',
                game_over: 'Game Over',
                start_game: 'Start New Game',
                view_collection: 'View Collection',
                sort: '⇅ Sort',
                recenter: 'Recenter Clock',
                zoom_in: 'Zoom In',
                zoom_out: 'Zoom Out',
                restart: 'Play Again',
                view_board: 'View Board',
                tutorial_hint: 'Hint',
                tutorial_hint_tip: 'Replay tutorial guidance for the current step',
                cheat_sheet: 'Cheat Sheet',
                cheat_sheet_tip: 'Open quick reference cheat sheet anytime'
            },
            settlement: {
                details_summary: 'View Detailed Rankings & Score Breakdown',
                mvp_title: 'Match MVP',
                player_standing: 'Your Standing'
            },
            phase_tracker: {
                bid: 'Minute Bidding',
                reveal: 'Card Reveal',
                pick: 'Pick Hour',
                resolve: 'Resolution',
                status_bid: 'Choose 1 Minute Card to play',
                status_reveal: 'Revealing cards & comparing ranks',
                status_pick: 'Claim Hour Cards in rank order',
                status_your_pick: '▶ [{rank}] Your turn to pick an Hour Card',
                status_ai_pick: '⧖ [{rank}] {name} is picking an Hour Card',
                status_minute_jump: '◈ Minute Hand: Decide jump direction',
                status_second_choice: '◈ Second Hand: Pick final card from 2 cards',
                status_resolve: 'Round resolved · Click "Next Round"',
                status_round_end: 'Resolving round penalties',
                death_seal_title: '☠ Hour Card [12 Death] Revealed!',
                death_seal_desc: 'All roles other than Time Sin are sealed from using abilities this round.'
            },
            discard_pile: {
                title: 'Played Cards Record',
                empty: 'No Cards Played',
                empty_sub: 'Click to view played cards record',
                last_played: 'Last Played Card',
                modal_title: 'Played Cards Record',
                modal_subtitle: 'Round {round} · {count} cards played',
                tab_history: 'Player History',
                tab_timeline: 'By Trick / Round',
                face_down_card: 'Face-down Discard',
                tab_matrix: 'Number Matrix (1~60)',
                trick_title: 'Round {trick}',
                cards_count: '{count} cards',
                unplayed_count: '{count} remaining unplayed',
                tooltip: 'Click to view played cards record ({count} cards)',
                retrieve_badge: '↩ Retrieve',
                hand_count_tag: 'Hand'
            },
            hour_deck: {
                modal_title: 'Hour Deck Public Breakdown',
                tooltip: 'Click to view public Hour Deck breakdown',
                remaining_badge: 'Deck Remaining {rem} / {total}',
                locked_badge: 'Locked Precious {locked} / 12',
                privacy_note: 'Shows only public deck remaining & clock counts; deck order, top card, and unrevealed precious cards stay hidden.',
                not_started: 'No active match yet. Start a game to inspect the Hour Deck breakdown.',
                in_deck: 'Deck',
                drawn: 'Out',
                locked_tag: '★Locked',
                on_clock: 'Clock: {count}',
                copies_left: 'Deck: {rem} / 2'
            },
            labels: {
                you_are: 'You are: ',
                you_tag: '★Me',
                mana: 'MP',
                gear_hp: 'Life',
                shield: 'Shield',
                collected: 'Cards',
                hand_count: 'Hand: ',
                position: 'Pos: ',
                not_on_board: 'Not Placed',
                ejected: 'Devoured',
                round: 'Round {round}',
                game_round: 'Game {round}',
                deck_remain: 'Deck Left',
                precious: '★ Precious'
            },
            tabs: {
                game: 'Game Stage',
                rules: 'Rules',
                settings: 'Settings',
                current_round: 'Current',
                history: 'History',
                scores: 'Scores'
            },
            scores: {
                tab_standings: 'Standings',
                tab_special_victory: 'Victory',
                tab_history: 'Score History',
                round_summary: 'Round {round} Summary',
                empty_title: 'Round 1 in Progress',
                empty_desc: 'After each round ends, round scores, devouring status, and cumulative totals will appear here.',
                mini_hunt: 'Hunt',
                mini_lock: 'Lock',
                mini_sin: 'Time Sin',
                mini_sin_ejected: 'Devoured',
                mini_3p_survivors: 'Survived',
                view_details: 'Click to view details'
            },
            settings: {
                title: 'Game Settings',
                language: '語言 / Language',
                lang_zh: '繁體中文 (Traditional Chinese)',
                lang_en: 'English (英文)',
                ai_difficulty_title: 'AI Difficulty',
                ai_difficulty_normal: 'Normal (Enhanced Algorithm)',
                ai_difficulty_easy: 'Easy (Legacy Baseline)',
                ai_difficulty_desc: 'Normal features evolution-driven bidding and long-term card pacing; Easy retains the original baseline logic.',
                auto_next_mode_title: 'Auto-Advance Round Mode',
                auto_next_mode_smooth: 'Smooth (2.0s / 2.5s)',
                auto_next_mode_relaxed: 'Relaxed (3.5s / 5.0s)',
                auto_next_mode_manual: 'Manual',
                auto_next_mode_desc: 'Wait time for normal turns / major events (devour or evolution). Confirmed spectators use 0.9s unless Manual is selected.',
                sequential_effects: 'Sequential Effects (One by One)',
                sequential_effects_desc: 'Play floating texts, damage effects, and board movements sequentially instead of simultaneously.',
                screen_shake: 'Screen Shake on GP Loss',
                screen_shake_desc: 'Trigger a brief screen shake feedback when Player 1 loses GP from penalties or encroachment.',
                reduced_motion: 'Reduced Motion (Accessibility)',
                reduced_motion_desc: 'Disable screen shake and minimize non-essential transitions and bouncing animations for visual comfort.',
                colorblind_mode: 'Colorblind Friendly Mode (Geometric Silhouettes & Badges)',
                colorblind_mode_desc: 'Adds geometric shield, triangle, and diamond baseplates with role badges to tokens for high-contrast accessibility.',
                fan_hand_layout: 'Fan-Shaped Hand Layout',
                fan_hand_layout_desc: 'Spread Minute Cards in a right-overlapping fan on Modern desktop view, lifting upright on hover (mobile stays flat horizontal scroll).',
                left_sidebar_title: 'Left Sidebar Panels (Modern)',
                left_sidebar_desc: 'Evolution & Abilities and Game Log stay always visible; other panels are hidden by default and can be toggled on here.',
                sidebar_phase_tracker: 'Show Round Phase Tracker',
                sidebar_scores: 'Show Scoreboard Panel',
                sidebar_players: 'Show Players Panel',
                sidebar_played: 'Show Current Turn Panel',
                save_code_title: 'Unfinished Game Save Code',
                save_code_desc: 'Exportable in single-player before/after a turn; import to resume your progress.',
                export_save_code_btn: 'Export & Copy Save Code',
                import_save_code_title: 'Import Save Code to Resume',
                import_save_code_btn: 'Load & Resume',
                custom_font_title: 'Custom Font (Live Preview)',
                custom_font_upload_btn: 'Upload Font File (.ttf, .otf, .woff, .woff2)',
                custom_font_reset_btn: 'Reset to Default Font',
                custom_font_status_default: 'Using default system font',
                credits_link: 'Asset Credits & Licences',
                credits_desc: 'Music, sound, icons, fonts and libraries used in the game, with their licences and attribution.',
                custom_font_status_applied: 'Live custom font applied: {name}',
                custom_font_status_error: 'Failed to load font. Please check the file format.',
                custom_font_preview_text: 'Eaten into Memory 0123456789 ── Gears & Clocks',
                tab_general: 'General',
                tab_fx_showcase: 'Added Effects',
                fx_showcase_title: 'Added Visual Effects Showcase',
                fx_showcase_desc: 'Inspect and preview visual effects and sprite animations currently integrated into the game.',
                fx_evolve_title: 'Time Demon Evolution Spark',
                fx_evolve_meta: 'assets/fx/hit-spark-white-32.png · 256×32 (8 slots / 7 active) · White ADD blend',
                fx_evolve_desc: 'Plays a frame-by-frame golden spark burst on the character token when a Juvenile Time Demon evolves into Hour, Minute, or Second Hand.',
                fx_shake_title: 'Hit Screen & Token Shake',
                fx_shake_meta: 'GSAP Timeline · Trigger: GP Loss / Execution / Erosion',
                fx_shake_desc: 'Triggers a brief screen shake and horizontal token jitter when a player loses GP from execution or Sin erosion.',
                fx_float_title: 'Combat Floating Numbers',
                fx_float_meta: 'ui_hud_fx.js · Shield Block / GP Change / MP Recharge',
                fx_float_desc: 'Spawns staggered, color-coded floating combat text above tokens or HUD cards.',
                fx_replay_btn: 'Replay Preview'
            },
            hints: {
                drag_to_play: '✦ Release to play',
                pick_hour: 'Select an Hour Card',
                waiting_input: 'Please play a card...',
                waiting_hour_choice: 'Pick an Hour Card on the board...',
                waiting_opponents: 'Waiting for opponents to pick hour cards...',
                waiting_minute_choice: 'Waiting for Minute Hand choice...',
                waiting_ability_choice: 'Decide whether to use ability...',
                waiting_second_final: 'Complete Second Hand pick...',
                comparing_minute: 'Comparing minute cards...',
                comparing_minute_skip: 'Comparing minute values... (Click anywhere to skip)',
                sec_ability_select_two: '◆ Second Hand: Select 2 minute cards.',
                sec_ability_ready: '◆ 2 cards selected. Click "Confirm Play".'
            },
            tactics: {
                danger: '▲ Danger',
                danger_max: '▲ High Risk (Max Hour)',
                danger_sin: '▲ High Risk (Near Sin)',
                safe: '⛨ Safe',
                recipe: '★ Evolution Fit',
                precious: '◆ Precious',
                tier_low: 'Safe Low',
                tier_mid: 'Mid Range',
                tier_high: 'High Bid'
            },
            combat_float: {
                penalty_max: '-1 GP (Max Hour Penalty)',
                penalty_sin: '-1 GP (Sin Encroachment)',
                ejected: '☠ Devoured!',
                shield_block: '⛨ Shield Blocked!',
                mana_spend: '-{n} MP',
                mana_gain: '+{n} MP',
                sin_recharge: '+{diff} MP (Sin Recharge)'
            },
            match_highlights: {
                champion: '★ Champion',
                collector: '◆ Memory Collector',
                survivor: '⛨ Resilient Survivor',
                pioneer: '◆ Speed Pioneer',
                destiny: '✦ Destiny Seeker',
                awakened: '⧖ Awakened',
                hunter: '◆ Apex Hunter'
            },
            clash: {
                gathering: '⧖ Players committed cards, preparing to reveal…',
                revealing: '◈ Revealing minute cards from all players…',
                comparing: '◆ Comparing values to decide turn order…',
                resolved: '✦ Turn order determined!',
                continue_prompt: '▲ Click anywhere to continue ({sec}s auto proceed)'
            },
            angel_open_bid: {
                title: "The Angel's Open Bid",
                body: '{name} plays an open bid of {value}. Everyone bids this round knowing this card.',
                confirm: 'Understood — start bidding',
                badge: 'Open bid {value}',
                seat_label: 'Angel Seat',
                minimize: 'Compact',
                expand: 'Expand'
            },
            hand_compact: {
                played: 'Played {value}',
                standby: 'Standby',
                remaining: '{count} left',
                peek: 'Peek Hand',
                collapse: 'Hide Hand'
            },
            intel_hub: {
                scores: 'Scores',
                players: 'Roles',
                progress: 'Abilities',
                current_turn: 'Turn',
                log: 'Log',
                top_card_peek: 'Top {num} ({age})'
            },
            hud: {
                round_label: ' Rnd',
                turn_label: ' Turn',
                deck_label: ' Deck'
            },
            prebid_strip: {
                label: 'Pre-Bid Skills'
            },
            online_lobby: {
                zone_quick: 'Quick Start',
                zone_public: 'Open Public Rooms',
                zone_room: 'Create or Join by Room Code',
                advanced_server: 'Advanced: Custom Server URL',
                emotes_drawer: 'Room Quick Emotes',
                pure_modes_label: 'Pure Bidding (No Roles or Abilities)'
            },
            round_ready: {
                title: 'Game {round} Summary',
                subtitle: 'Hands redealt, preparing for Game {nextRound}',
                ready_btn: 'Ready',
                col_rank: 'Rank',
                col_player: 'Player',
                col_role: 'Role',
                col_round_score: 'Round Pts',
                col_total_score: 'Total Pts',
                pts_gear: '+{gear} GP',
                pts_total: '{pts} pts',
                ejected: '(Devoured)',
                focus_round_score: 'Round Gain',
                focus_standing: 'Standing',
                focus_special: 'Special Victory',
                focus_gap: 'Gap to Leader',
                focus_leading: 'Leading by +{gap}',
                focus_tied_lead: 'Tied for #1',
                focus_behind: '-{gap} behind #1',
                focus_devoured: 'Devoured',
                focus_locked: 'Locked {count}/12',
                focus_hunted: 'Hunted {hunted}/{total}',
                focus_sin_devoured: 'Time Sin Devoured',
                focus_sin_gp: 'Time Sin {gp} GP',
                review: {
                    title: 'Round Review (Game {round})',
                    high_clock_penalty: 'High-position penalties {count} time(s){positions}',
                    high_clock_penalty_item: 'Turn {turn} · position {position}',
                    high_clock_penalty_none: 'No high-position penalties this game',
                    evaded: 'Escaped danger {count} time(s)',
                    evaded_minute: 'Turn {turn} · Minute Hand shift ({from} → {to})',
                    evaded_second: 'Turn {turn} · {ability} (switched to {chosen})',
                    ability_second_final: 'Second Hand choice',
                    ability_second_swap: 'Second Hand 1/60 swap',
                    evaded_none: 'No escapes this game',
                    mp: 'Spent {spent} MP, {pct}% on key turns',
                    mp_none: 'No abilities used this game'
                }
            },
            game_over: {
                review: {
                    title: 'Final Review',
                    high_clock_penalty: 'High-position penalties {count} time(s){positions}',
                    evaded: 'Escaped danger {count} time(s)',
                    mp: 'Spent {spent} MP, {pct}% on key turns',
                    mp_none: 'No abilities used this game',
                    no_data: 'No data',
                    table_title: 'Round-by-round',
                    col_round: 'Game',
                    col_high_clock_penalty: 'High-clock penalties',
                    col_evaded: 'Escapes',
                    col_mp: 'Key-turn MP %',
                    row_round: 'Game {round}',
                    mp_pct: '{pct}%'
                }
            },
            special_victory: {
                title: '★ Special Victory Progress',
                demon_hunt_title: '◆ Time Sin: Total Hunt (Bonus)',
                demon_hunt_desc: 'Devour all Time Demons once by Round 2/3/4 for +6/+4/+2 bonus points',
                demon_hunt_status_achieved: '✦ Achieved (Total Hunt Complete)',
                demon_hunt_status_in_progress: 'In Progress ({current}/3)',
                ejected_tag: '☠ Devoured',
                not_ejected_tag: '⛨ Never Devoured',
                curse_lock_title: '◈ The Cursed: Lock of Memory',
                curse_lock_desc: 'Lock 12 Precious Cards on the clock face',
                curse_lock_status_achieved: '✦ Achieved (Memories Locked)',
                curse_lock_status_in_progress: 'In Progress ({current}/12)',
                locked_marks: 'Locked Positions:',
                locked_none: 'None',
                mode_3p_title: '◈ 3P Pointer Speed Clash',
                mode_3p_desc: 'Pure gear score speed clash (highest score wins)',
                survived_tag: '⛨ Survived ({gears} GP)',
                defeated_tag: '☠ Devoured'
            }
        },
        abilities: {
            target_role: 'Target Role:',
            no_available_role: 'No Role Available',
            condition_met: '✦ Condition Met! Evolves at end of round',
            cond_ages: '1. Ages {ages}/3, Precious {precious}/1',
            cond_numbers: '2. Values {numbers}/4, Precious {precious}/1',
            cond_total: '3. Total {total}/5, Precious {precious}/2',
            cond_precious: '4. Precious {precious}/3 (Any)',
            cond_label_ages: 'Ages',
            cond_label_numbers: 'Values',
            cond_label_total: 'Total',
            cond_label_precious: 'Precious',
            hour_desc: '⧖ Scry Deck Top + ◆ 1 MP: Move top card to bottom',
            hour_top_card: '⧖ Top Card: <strong>{number}</strong> <span style="font-size:0.8rem; color:#ccc;">{age}</span> {star}',
            hour_deck_empty: '(Deck Empty)',
            hour_predict_disabled: '✕ Prediction Disabled',
            hour_move_btn: '{cost} MP<br><span style="font-size:0.8rem; font-weight:normal;">Move top card to bottom</span>',
            hour_move_again_btn: '{cost} MP<br><span style="font-size:0.8rem; font-weight:bold;">↻ Move again (1 left)</span>',
            min_desc: '◆ 2 MP: Move to adjacent space with Hour Card',
            min_prompt: '◆ Select move direction (adjacent space with Hour Card only):',
            min_btn_ccw: '↺ Counter-Clockwise',
            min_btn_cw: '↻ Clockwise',
            min_btn_skip: 'Skip',
            min_passive_text: 'When obtaining an Hour Card, spend {cost} MP to move to an adjacent (connected) space with an Hour Card (cannot skip empty spaces).',
            min_passive_disabled: '<span style="color:#888; text-decoration:line-through;">Spend {cost} MP to move upon getting Hour Card.</span><br><span style="color:#ff6b6b; font-weight:bold;">(✕ Sealed this round)</span>',
            sec_desc: '◆ 3 MP: Play 2 cards, pick 1',
            sec_btn_play: '{cost} MP<br><span style="font-size:0.8rem; font-weight:normal;">Play 2, pick 1 upon reveal</span>',
            sec_btn_cancel: 'Cancel',
            sec_pick_one_prompt: 'Select 1 card...',
            sec_pick_two_hint: '▲ Select 2 cards from your hand',
            sec_btn_swap: '{cost} MP: Play [{from}] as [{to}]',
            sec_swap_hint: 'Play 60 as 1 if 1 was played; play 1 as 60 if 60 was played.',
            sin_mode_near: 'Penalty Target: Nearest (Pull Devour)',
            sin_mode_max: 'Penalty Target: Highest Value (Default)',
            sin_btn_pull: '{cost} MP<br><span style="font-size:0.8rem; font-weight:normal;">Pull Devour</span>',
            sin_pull_tip: 'Win an Hour Card to land & penalize nearest; if missed, fall back to default and refund MP',
            sin_btn_seal: '{cost} MP<br><span style="font-size:0.8rem; font-weight:normal;">Seal Demon</span>',
            sin_seal_tip: 'Seal all demon abilities this round (1-turn cooldown)',
            sin_seal_cd: 'Cooldown ({turns}t)',
            sin_btn_skip_recover: 'Skip Bid & Discard (+1 MP)',
            sin_skip_recover_tip: 'Pick 1 hand card to discard face-down and gain +1 MP (cap: starting GP + 2); only Time Sin skips bidding while others bid normally.',
            sin_acted: 'Acted',
            sin_lack_mana: 'Need MP ({cost})',
            locked_btn: '✕ Ability Sealed',
            hour_swap_top_btn: '{cost} MP<br><span style="font-size:0.8rem; font-weight:normal;">Swap Top (Unlocked Card ⇄ Deck Top & Move)</span>',
            cursed_protect_prompt: '⛨ Spend Shield to Remotely Guard 0-GP Time Demon on Locked Precious Spot (-2 Shield):',
            angel_open_bid_banner: '✦ Angel Revealed Bid: ',
            angel_title: 'Angel',
            angel_title_awakened: 'Angel (Awakened: {role})',
            angel_summary_deducted: 'GP Deducted This Round: ',
            angel_summary_score_hint: ' (1:1 score at round end)',
            angel_summary_mp_hint: ' (General penalty -1 MP, Precious +1 MP)',
            angel_summary_awakening_label: 'Awakening: ',
            angel_summary_awakened_val: 'Inherited "{role}"',
            angel_summary_unawakened: 'Pending (evolves after both Time Demons)',
            angel_protect_prompt: '⛨ Angel Guardian (1 MP + 1 GP, save up to 1):',
            angel_protect_btn: '⛨ Guard {name} (Pos {pos} / {gp} GP)',
            angel_flight_prompt: '✦ Angel "Flight" (Choose next-turn position):',
            angel_flight_btn: '✦ Fly to {pos} ({dir} {step} · {cost} MP)',
            angel_dir_cw: 'CW',
            angel_dir_ccw: 'CCW',
            angel_step_1: '1-step',
            angel_step_2: '2-step',
            angel_peek_locked: '⧖ [Deck Foresight] Ability sealed; foresight disabled.',
            angel_peek_top: '⧖ [Deck Foresight] Next top card: [ {num}{star} ] ({age})',
            angel_peek_empty: '⧖ [Deck Foresight] Hour deck is empty.',
            angel_hour_move_btn: '{cost} MP: Move top card to bottom ({left} left)',
            angel_secret_locked: 'Ability Sealed (Open Bid Forced)',
            angel_secret_on: '✓ Secret Bid Armed (-{cost} MP on play)',
            angel_secret_off: 'Switch to Secret Bid ({cost} MP)'
        },
        tutorial: {
            prev_btn: '◀ Previous',
            next_btn: 'Next ▶',
            skip_btn: 'Skip Tutorial',
            sheet_btn: 'Cheat Sheet',
            history_tag: '(History)',
            latest_tag: 'Latest',
            turn_prefix: '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ Tutorial can be disabled in Settings</div>',
            welcome_prefix: '<strong>✦ Welcome to Eaten into Memory!</strong><br>',
            step0_welcome: '<strong>✦ Welcome to Eaten into Memory!</strong><br>Click "<strong>Next Round</strong>" to reveal Hour Cards and start bidding.',
            step0_start_action: 'Click "<strong>Next Round</strong>" to reveal Hour Cards and start bidding.',
            click_anywhere_continue: '<br><span style="color:#ffd27f; font-size:0.85em;">▸ Click anywhere to continue to the next tutorial</span>',
            step1_drag_minute: '<strong>Step 1: Choose a Minute Card to play</strong><br>• <strong>Controls:</strong> Drag toward the clock face and release, or <strong>click a card and then click "Confirm Play"</strong>.<br>◈ <strong>Tactics:</strong> Higher cards claim safe spots & memories; smaller cards stay off the clock face to avoid landing on a new high-risk position—but your previous position stays and can still be penalized.',
            step1_select_minute_hint: '<strong>Step 1: Click "Confirm Play"</strong><br>Selected card <strong>[{value}]</strong>. Click "Confirm Play" to commit face-down, or drag it up to the clock face!',
            step1_sec_ability_select: '<strong>Second Hand ({count}/2): Select 2 Minute Cards</strong><br>Click "Confirm Play" after picking 2 cards.',
            step1_sec_ability_confirm: '<strong>Second Hand: Click "Confirm Play"</strong><br>Commit both selected cards face-down!',
            step3_select_hour: '<strong>Step 3: Click a glowing Hour Space</strong><br>Move your piece there and claim the Hour Card!',
            step3_no_hour_notice: '<strong>【Tactical Notice: Staying Off the Clock Face】</strong><br>⛨ <strong>Advantage (Safety):</strong> You do not enter the clock face this round, so you avoid landing on a new high-risk position—but your previous position stays and can still be penalized.<br>▲ <strong>Disadvantage:</strong> You gain no Hour Cards, delaying memory collection for character evolution.',
            penalty_sin: '<br><span style="color:#feca57;">▲ Current Rule: "Nearest to Sin penalized"!</span>',
            penalty_max: '<br><span style="color:#ff6b6b;">▲ Current Rule: "Highest Hour penalized"! Stay away from 12!</span>',
            step_hour_ability: '<strong>Hour Hand Ability (Before Playing):</strong> Check the top Hour Card above. Spend 1 MP to move risky high cards to the bottom of the deck, or play a Minute Card directly to skip.',
            step_sin_ability: '<strong>Time Sin Abilities (Before Playing, Pick 1):</strong> Activate 【Pull Devour (2 MP)】 to enter the clock if you win an Hour Card and penalize the nearest player, 【Seal Demon (3 MP, 1-turn CD)】 to block all demon abilities this round, or 【Skip-Bid Discard (+1 MP)】 to skip bidding and gain 1 MP (cap: starting GP + 2); or play a Minute Card directly.',
            step_sec_ability_intro: '<strong>Second Hand Ability (Before Playing):</strong> Spend 3 MP to commit 2 Minute Cards face-down and pick 1 after reveal; or play 1 Minute Card normally.',
            step_young_shield: '<strong>⛨ Young Demon Auto-Shield Ready:</strong> With MP ≥ 3, if you are about to be penalized, all MP will automatically be spent to negate 1 hit (once per match).',
            step_minute_ability: '<strong>Minute Hand: Choose Move Direction</strong><br>Spend 2 MP to move clockwise or counter-clockwise to an immediately adjacent space with an Hour Card (or click Skip).',
            step_second_ability: '<strong>Second Hand:</strong> Choose 1 final card from the two committed Minute Cards!',
            step4_round_done: '<strong>Round Resolved!</strong> Click "Next Round" to begin the next round.',
            step4_deduction_diff_note: '<br><span style="color:#ffd27f; font-size:0.88em;">※ <strong>Penalty Reminder:</strong> Time Demons lose GP directly on penalty (Young Demons with MP ≥ 3 can spend all MP to block once); <strong>Cursed One</strong> (uncapped Shield, equals current GP) <strong>spends 2 Shield first</strong>; <strong>Time Sin</strong> has no Shield and loses 2 MP instead (floor 0, no GP loss).</span>',
            step_next_round: '<strong>Click "Next Round"</strong><br>Resolve movements and start next round!',
            role_scoring_young: '<strong>【◈ Young Time Demon: Scoring & Victory (1/2)】</strong><br>• <strong>Base Score:</strong> Each surviving GP shown below at the end of each game converts 1:1 to score points!<br>• <strong>Survive Together:</strong> Evolve and avoid a full Time Demon wipeout (if all Time Demons are devoured, Time Sin wins immediately).',
            role_scoring_young_2: '<strong>【◈ Young Time Demon: Evolution & Defense (2/2)】</strong><br>• <strong>Evolution Goal:</strong> Compete for Hour Cards to complete any of the 4 recipes in the Abilities panel and evolve into Hour, Minute, or Second Hand! Surviving evolved Time Demons earn a <strong>+3 pts</strong> faction bonus at the end of 4P/5P!<br>• <strong>Emergency Shield:</strong> With MP ≥ 3, automatically spend all MP to completely negate 1 incoming penalty (once per match).',
            role_scoring_hour: '<strong>【◈ Time Hand: Scoring & Tactics】</strong><br>• <strong>GP = Score:</strong> Retain GP until game end to convert to maximum total points!<br>• <strong>Foresight:</strong> Automatically reveals the next Hour Card atop the deck each round.<br>• <strong>Deck Manipulation:</strong> Spend MP to move lethal high cards (11, 12) to the bottom, ensuring safe low-number cards appear and preserving your GP!',
            role_scoring_minute: '<strong>【◈ Minute Hand: Scoring & Tactics】</strong><br>• <strong>GP = Score:</strong> Retain GP until game end to convert to maximum total points!<br>• <strong>Adjacent Shift:</strong> After claiming an Hour Card, once the clock face holds at least as many Hour Cards as total players, spend a flat 2 MP to move clockwise or counter-clockwise to an immediately adjacent (connected) space with an Hour Card (e.g. 9 to 8 or 12 to 1; cannot skip empty spaces), escaping lethal position 12!',
            role_scoring_second: '<strong>【◈ Second Hand: Scoring & Tactics】</strong><br>• <strong>GP = Score:</strong> Retain GP until game end to convert to maximum total points!<br>• <strong>Dual-Card Ambush:</strong> Spend 3 MP on crucial turns to commit 2 face-down Minute Cards. After all others reveal, choose the ideal card to seize safe spots or intentionally take 3rd place to avoid penalties!',
            role_scoring_sin: '<strong>【◆ Time Sin: Hunting & Scoring Guide】</strong><br>• <strong>No Shield &amp; GP+2 MP Cap:</strong> Time Sin has no Shield; starting MP equals starting GP with a fixed cap of <strong>starting GP + 2</strong> (floor 0, unchanged mid-game). Off the clock face by default—Hour Cards won without Pull Devour are removed from the game. Any penalty deducts 2 MP (min 0, no GP loss).<br>• <strong>Base Score:</strong> Remaining GP at game end convert to score.<br>• <strong>✦ Total Hunt Bonus:</strong> In 5P, devour each Time Demon <strong>at least once</strong> by end of Game 2 / 3 / 4 for +6 / +4 / +2 bonus points.<br>• <strong>▲ Starvation:</strong> If no demon is devoured in a game, lose 2 GP from that game\'s score (min 0, never ejected).<br>• <strong>Abilities (Pick 1 Pre-Bid):</strong> 【Pull Devour (2 MP)】 enters the clock if you win an Hour Card, penalizes the nearest target, and leaves after Phase 5 (full MP refund &amp; default penalty if missed); 【Seal (3 MP, 1-turn CD)】 blocks all demon abilities; 【Skip-Bid Discard (+1 MP)】 skips bidding and discards 1 Minute Card face-down for +1 MP.',
            role_scoring_scz: '<strong>【◈ Cursed One: Memory Lock & Scoring Guide】</strong><br>• <strong>Shield & GP Mechanic:</strong> Starts and resets to current GP (min 1, uncapped). Penalties deduct 2 Shield first; when Shield drops below 1, lose 1 GP and refill Shield.<br>• <strong>Base Score:</strong> Remaining GP at game end convert to score.<br>• <strong>◈ Core Mission:</strong> Land on 【★ Precious Hour Cards】to lock them permanently onto the clock face!<br>• <strong>★ Early Bonus Points:</strong> Locking 12 cards by end of Game 2 / 3 / 4 grants <strong>+6 / +4 / +2 bonus points</strong>!<br>• <strong>☠ Final Penalty:</strong> If fewer than 12 cards are locked by the end of Game 5, lose <strong>2 pts per missing card</strong>! Prioritize Precious Cards!',
            role_scoring_angel: '<strong>【✦ Angel: Sacrifice & Guardian Guide】</strong><br>• <strong>Inverted Scoring:</strong> Each GP lost during a game converts <strong>1:1 into score</strong>, even if devoured!<br>• <strong>Open Bid & Recharge:</strong> MP cap equals 2× starting GP; bids face-up first each turn and recovers 1 MP when claiming a 【★ Precious Hour Card】.<br>• <strong>Core Abilities:</strong> <strong>Flight (1 MP)</strong> moves to a non-penalized clock spot after finishing last or surviving penalty; <strong>Guardian (1 MP + 1 GP)</strong> absorbs a penalty for an ally at your spot.<br>• <strong>✦ Awakening:</strong> Once both Young Demons evolve, Angel inherits the unchosen Hand power (Hour foresight / Minute cross-spot flight / Second 1 MP secret bid & 1↔60 swap).',
            role_evolved_notice: '<strong>✦【Evolved into {roleName}!】</strong><br>You have evolved! You will earn a <strong>+3 pts</strong> faction bonus at game end! Use your new powers to safeguard GP and maximize your score!',
            role_scz_hour_hint: '<br><span style="color:#00d2d3;">◈ <strong>Cursed One Tip:</strong> Prioritize 【★ Precious Cards】! Stepping on one permanently locks it, rushing towards 12 cards for bonus points and avoiding the -2 pts per missing card penalty!</span>',
            role_sin_hour_hint: '<br><span style="color:#feca57;">◈ <strong>Time Sin Tip:</strong> Before playing cards, activate 【Pull Devour (2 MP)】 to enter the clock and penalize the nearest target, or 【Skip-Bid Discard (+1 MP)】 to build MP (cap: starting GP + 2)!</span>',
            role_progress_scz: 'Clock Face Locked Precious Cards: {count}/12 (Game {round})',
            role_progress_sin: 'Special Victory Progress: Not yet devoured: [{targets}] ({count}/3 devoured)',
            role_progress_sin_complete: 'Special Victory Progress: All 3 Time Demons have been devoured! ✦',
            role_progress_young: 'Backpack Hour Cards: {count} collected. Continue collecting to evolve!',
            pure_mode_intro: '<strong>【Pure Bidding Mode · Quick Rules】</strong><br>• <strong>No Roles or Abilities:</strong> All players are equal—no special abilities, no MP, no evolution, and no Precious Cards.<br>• <strong>Bidding & Movement:</strong> Each round reveals 2 Hour Cards; the top 2 Minute Card bidders pick an Hour Card and move there, while others stay as they are (their position from last turn is unchanged, and they can still be penalized).<br>• <strong>Penalty & Devour:</strong> At round end, the player(s) at the highest clock position (nearest 12) lose 1 GP; dropping below 0 GP devours you out of the current game.<br>• <strong>Victory:</strong> Play {rounds} rotating games—surviving GP converts 1:1 to score, and the highest total score wins!<br><br>Click "<strong>Next Round</strong>" to begin.',
            step_penalty_spotlight: '<strong>Execution Notice:</strong> Highest hour or player closest to Sin is penalized! Demons lose GP directly, Cursed loses shield first, and Time Sin loses 2 MP.'
        },
        logs: {
            round_start: '--- Game {round} Round {turn} Started ---',
            hour_drawn: 'Hour Cards Drawn: [{c1}, {c2}]',
            waiting_minute: 'Waiting for players to play Minute Cards...',
            sin_pull_activated: '◆【Time Sin】Ability activated! Nearest player will be penalized.',
            sin_rule_default: '【Time Sin】Highest clock position penalized (near 12).',
            sin_seal_ai: '◆【Time Sin】(AI) Spent {cost} MP on "Seal"! All demon abilities blocked this round.',
            sec_ability_ai: '⧖【Second Hand】{name} (AI) Spent {cost} MP to commit 2 cards (pick 1).',
            evolution_success: '✦【Evolved】{oldRole} met condition "{condition}"! Evolved into: {newRole}',
            hour_top_to_bottom: '⧖【Hour Hand】{name} spent {cost} MP to move top card ({num}) to bottom.',
            minute_hand_moved: '⧖【Minute Hand】{name} spent {cost} MP, moved {dir} to space {pos}.',
            balance_g4: '§【Balance G4】Deck > 26, removed {count} non-precious 1s.'
        },
        rules: {
            manual_html: `
					<h2 style="color: var(--accent-color); border-bottom: 2px solid #444; padding-bottom: 10px; margin-top: 0;"><img class="rules-inline-icon" src="assets/icons/game-icons/pocket-watch.svg" alt="" aria-hidden="true">Game Rules & Guide</h2>
					<div style="background: rgba(0,0,0,0.3); padding: 15px; border-radius: 8px; margin-bottom: 25px; border: 1px solid #444;">
						<h3 style="color: #feca57; margin-top: 0; display: flex; align-items: center; gap: 8px;">
							<span>⧖</span> <img class="rules-inline-icon" src="assets/icons/game-icons/clockwork.svg" alt="" aria-hidden="true">Core Mechanics
						</h3>
						<p><strong>Goal:</strong> Players use Minute Cards to bid for selection order of Hour Cards, securing safe positions on the clock face to protect their Gear Life.</p>
						<ul style="padding-left: 20px; margin-bottom: 0;">
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/sundial.svg" alt="" aria-hidden="true">Clock Hours:</strong> The character whose position is closest to <strong>12</strong> loses 1 GP at round end.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/card-pick.svg" alt="" aria-hidden="true">Hour Cards (Board):</strong> Divided into Child (6), Youth (10), Adult (10), Middle-aged (9), and Death (1) eras. <img class="rules-inline-icon" src="assets/icons/game-icons/round-star.svg" alt="" aria-hidden="true">Precious (★) cards are distributed each game (12 in total, excluding Death). When the <strong>12 Death</strong> card is revealed, no role other than Time Sin can use any abilities that round.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/buy-card.svg" alt="" aria-hidden="true">Minute Cards (Hand):</strong> Values 1 - 60 used for blind bidding. Highest value picks first.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/gears.svg" alt="" aria-hidden="true">GP Points (Life / MP):</strong> Remaining GP become player score at each game (round) end. If GP drops <img class="rules-inline-icon" src="assets/icons/game-icons/empty-hourglass.svg" alt="" aria-hidden="true">below 0 (i.e. -1), the soul is <strong>Devoured (returns next game)</strong>. At 0 GP you are still alive; it takes another hit to be devoured.</li>
							<li><strong>Off-Clock <img class="rules-inline-icon" src="assets/icons/game-icons/heart-wings.svg" alt="" aria-hidden="true">Protection & Memory Cards:</strong> If you do not acquire an Hour Card in a round (due to lower Minute Card values), your character does not enter the clock face. Staying off the clock avoids landing on a new <img class="rules-inline-icon" src="assets/icons/game-icons/time-trap.svg" alt="" aria-hidden="true">high-risk position, but your previous position can still be penalized; you also cannot acquire the precious memory cards needed for evolution this round.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/checked-shield.svg" alt="" aria-hidden="true">Time Sin Mechanics &amp; Starvation:</strong> Time Sin has no Shield; starting MP equals starting GP with a fixed MP cap of starting GP + 2 (floor 0, unchanged mid-game), and stays off the clock face by default (Hour Cards won without Pull Devour are removed from the game). Any penalty deducts 2 MP (min 0, no GP loss). If no demon is devoured in a game, Time Sin loses 2 GP from that game's score to hunger (min 0, never ejected).</li>
						</ul>
					</div>

					<h3 style="color: #4cd137; margin-bottom: 15px;">↻ <img class="rules-inline-icon" src="assets/icons/game-icons/hourglass.svg" alt="" aria-hidden="true">Round Flow</h3>
					<div style="background: rgba(76, 209, 55, 0.08); padding: 15px; border-left: 4px solid #4cd137; border-radius: 0 8px 8px 0; margin-bottom: 25px;">
						<ol style="padding-left: 20px; margin: 0; line-height: 1.8; color: #eee;">
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/sands-of-time.svg" alt="" aria-hidden="true">Draw Hours:</strong> 2 Hour Cards revealed on board.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/dial-padlock.svg" alt="" aria-hidden="true">Blind Bid:</strong> Each player commits 1 Minute Card face down (Time Sin can activate Pull Devour, Seal, or Skip-Bid Discard before bidding).</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/pendulum-swing.svg" alt="" aria-hidden="true">Reveal & Move:</strong> Reveal cards; highest value picks an Hour Card and moves piece there.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/claw-slashes.svg" alt="" aria-hidden="true">Execution:</strong> Highest position (closest to 12) penalized by losing GP/<img class="rules-inline-icon" src="assets/icons/game-icons/energy-shield.svg" alt="" aria-hidden="true">shield/MP.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/explosion-rays.svg" alt="" aria-hidden="true">Evolution:</strong> Young demons collecting needed sets evolve at round end.</li>
							<li><strong><img class="rules-inline-icon" src="assets/icons/game-icons/backward-time.svg" alt="" aria-hidden="true">Game Resolution:</strong> After 12 rounds, leftover GP convert to score. Redeal cards for next game.</li>
						</ol>
						<div style="margin-top: 12px; background: rgba(0,0,0,0.25); border: 1px solid rgba(76, 209, 55, 0.35); border-radius: 6px; padding: 10px 12px; font-size: 0.88rem; line-height: 1.6;">
							<strong style="color: #4cd137;">◈ Hour Cards: Entering vs Staying Off the Clock Face:</strong><br>
							• <strong>▶ Entered Clock Face (Top 2):</strong> Claim revealed Hour Cards (1st chooses, 2nd takes remainder). Young Time Demons store them in inventory for evolution; Evolved demons leave cards on the board; Cursed One <img class="rules-inline-icon" src="assets/icons/game-icons/crossed-chains.svg" alt="" aria-hidden="true">locks precious cards. However, players must face end-of-round penalty risks near 12 o'clock.<br>
							• <strong>⛨ Off the Clock Face (3rd place and below):</strong> Gain NO Hour Cards this round (evolution progress pauses), but your position stays as it was last turn—you are still a penalty candidate at round end. Playing low cards to intentionally stay off the board avoids landing on a new high-risk position when lethal cards (11, 12) appear, but your previous position can still be penalized; it is not absolute safety.
						</div>
					</div>

					<h3 style="color: #00d2d3; margin-bottom: 15px;">✦ <img class="rules-inline-icon" src="assets/icons/game-icons/astrolabe.svg" alt="" aria-hidden="true">Game Modes</h3>
					<div style="overflow-x: auto;">
						<table style="width: 100%; border-collapse: collapse; margin-bottom: 25px; font-size: 0.9rem; background: rgba(255,255,255,0.05);">
							<thead>
								<tr style="background: rgba(255,255,255,0.1);">
									<th style="padding: 12px; border: 1px solid #555; text-align: left;">Feature</th>
									<th style="padding: 12px; border: 1px solid #555; color: #ff9ff3;">◈ 3P Confrontation</th>
									<th style="padding: 12px; border: 1px solid #555; color: #ff6b6b;">◈ 5P Role Play</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td style="padding: 10px; border: 1px solid #555;"><strong>Players & Games</strong></td>
									<td style="padding: 10px; border: 1px solid #555;">3 Players (Hour, Min, Sec), 3 Games</td>
									<td style="padding: 10px; border: 1px solid #555;">5 Players (3 Young Demons, 1 Time Sin, 1 Cursed One), 5 Games</td>
								</tr>
								<tr>
									<td style="padding: 10px; border: 1px solid #555;"><strong>Starting Form</strong></td>
									<td style="padding: 10px; border: 1px solid #555;">Evolved Forms (with active abilities)</td>
									<td style="padding: 10px; border: 1px solid #555;">Young Demons start unevolved (<img class="rules-inline-icon" src="assets/icons/game-icons/brain.svg" alt="" aria-hidden="true">collect cards to evolve)</td>
								</tr>
								<tr>
									<td style="padding: 10px; border: 1px solid #555;"><strong>Victory</strong></td>
									<td style="padding: 10px; border: 1px solid #555;">Highest Gear Score wins</td>
									<td style="padding: 10px; border: 1px solid #555;">Gear Score + bonuses/special victory (Cursed One: +6/+4/+2 for locking 12, or -2 per missing card; Time Sin Total Hunt: +6/+4/+2 in 5P by R2/3/4; Time Demon wipeout grants Time Sin victory)</td>
								</tr>
							</tbody>
						</table>
					</div>
            `,
            btn_detailed: 'Detailed Rules',
            detailed_title: 'Detailed Game Rules',
            btn_back_basic: 'Back to Summary',
            tab_flow: 'Core Flow',
            tab_modes: 'Game Modes',
            tab_roles: 'Roles & Evolution',
            tab_scoring: 'Penalty & Scoring',
            tab_faq: 'FAQ',
            detailed_flow: `
                <div class="rules-detail-card">
                    <h3>Core Resources: GP (Gears) &amp; MP</h3>
                    <ul>
                        <li><strong>GP (Gear Points):</strong> Represents both your health and end-of-round score. Penalties deduct 2 Shield first (for Cursed One), deduct MP (for Time Sin / Angel), or 1 GP for unshielded roles. Dropping below <strong>0 (negative)</strong> devours the player for the current game (revives next game with rotated hand).</li>
                        <li><strong>MP:</strong> Energy used for active/passive abilities and Young Demon defense. Refills to starting GP each game (unused in Pure Bidding; Angel cap is starting GP × 2, Time Sin cap is fixed at starting GP + 2 with a floor of 0 and does not change mid-game).</li>
                        <li><strong>Clock Positions (1-12):</strong> Higher numbers near <strong>12</strong> carry the highest penalty risk. End-of-turn penalties target all players with a clock position; a player who stays off the clock face keeps their previous position and can still be penalized.</li>
                    </ul>
                </div>
                <div class="rules-detail-card">
                    <h3>4-Step Turn Flow (12 Turns per Game)</h3>
                    <ol>
                        <li><strong>Turn Start &amp; Reveal:</strong> Draw 2 Hour Cards. In <strong>4P Mode Turn 1</strong>, Time Sin must <img class="rules-inline-icon" src="assets/icons/game-icons/card-discard.svg" alt="" aria-hidden="true">discard either its lowest or highest Minute Card before play.</li>
                        <li><strong>Simultaneous Bid:</strong> Surviving players commit 1 Minute Card face-down. Time Hand / Cursed One / Time Sin (Pull Devour, Seal, or Skip-Bid Discard +1 MP) may trigger pre-bid abilities; <img class="rules-inline-icon" src="assets/icons/game-icons/metronome.svg" alt="" aria-hidden="true">Second Hand may spend MP for Double Bid or 1 / 60 Swap.</li>
                        <li><strong>Reveal &amp; Draft:</strong> Highest Minute Card picks 1 Hour Card and moves to that position; 2nd highest takes the remaining card. 3rd+ stay off the clock, keeping their previous position, and can still be penalized. Minute Hand may jump spaces after drafting.</li>
                        <li><strong>Penalty &amp; Settlement:</strong> Resolve penalties and shields/GP/MP. After Turn 12 (or early termination), remaining GP converts 1:1 into score and hands rotate for the next game.</li>
                    </ol>
                </div>
            `,
            detailed_modes: `
                <div class="rules-detail-card" style="overflow-x:auto;">
                    <h3>4 Game Modes Comparison</h3>
                    <table class="rules-detail-table">
                        <thead>
                            <tr>
                                <th>Feature</th>
                                <th>5P Full Mode</th>
                                <th>4P Hunt Mode</th>
                                <th>3P Speed Mode</th>
                                <th>Pure Bidding (3P/4P/5P)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td><strong>Roster &amp; Games</strong></td>
                                <td>Standard: 3 Time Demons, 1 Time Sin, 1 Cursed One; Angel: 2 Time Demons, 1 Time Sin, 1 Cursed One, 1 Angel | 5 Games</td>
                                <td>3 Time Demons, 1 Time Sin | 4 Games</td>
                                <td>Hour, Minute, Second Hand | 3 Games</td>
                                <td>No Roles/Abilities | 3 / 4 / 5 Games</td>
                            </tr>
                            <tr>
                                <td><strong>Hand / Hour Deck</strong></td>
                                <td>12 Minute Cards | 36 Hour (12 Precious)</td>
                                <td>13 Minute Cards | 36 Hour (12 Precious)</td>
                                <td>13 Minute Cards | 24 Hour (No Precious)</td>
                                <td>12 (5P) / 13 (3P/4P) | 24 Hour</td>
                            </tr>
                            <tr>
                                <td><strong>Ability MP Costs</strong></td>
                                <td>Minute 2 MP / Second 3 MP</td>
                                <td>Minute 2 MP / Second 3 MP</td>
                                <td>Minute 2 MP / Second 2 MP</td>
                                <td>Disabled</td>
                            </tr>
                            <tr>
                                <td><strong>Mode Specials</strong></td>
                                <td>Total Hunt bonus (+6/+4/+2); Cursed One (+6/+4/+2 or -2 per missing card)</td>
                                <td><strong>No Total Hunt bonus</strong>; Time Sin discards lowest/highest card each game; sole lowest-scoring Time Demon gets 1 extra unused card in Game 4</td>
                                <td>Sole lowest-scoring Time Demon gets 1 extra unused card in Game 3</td>
                                <td>Pure GP survival; game ends early if 1 or fewer survive</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            `,
            detailed_roles: `
                <div class="rules-detail-grid">
                    <div class="rules-detail-card" style="border-left:4px solid #54a0ff;">
                        <h3 style="color:#54a0ff;">Young Time Demon (4P / Standard 5P / 5P Angel)</h3>
                        <p><strong>Role:</strong> Collect Hour Cards to meet an evolution recipe and become the Hour, Minute, or Second Hand.</p>
                        <p><strong>Passive — Last-Resort Defense:</strong> Once per match. When about to be penalized, if MP is at least 3, automatically spend all MP to negate that penalty. This cannot trigger while abilities are sealed.</p>
                        <p><strong>Evolution Recipes:</strong></p>
                        <ul>
                            <li><img class="rules-inline-icon" src="assets/icons/game-icons/gems.svg" alt="" aria-hidden="true">Long Life: 3 different ages and at least 1 Precious Card.</li>
                            <li>Fate Excerpt: 4 different numbers and at least 1 Precious Card.</li>
                            <li>Grand Career: 5 Hour Cards and at least 2 Precious Cards.</li>
                            <li>Cherished Memory: 3 Precious Cards.</li>
                        </ul>
                        <p><strong>Faction Victory:</strong> The Time Demon faction wins when Time Sin's GP drops below zero and Time Sin is devoured.</p>
                        <p><strong>Bonus:</strong> At the end of 4P/5P, each surviving evolved Time Demon earns +3 points.</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #ff9ff3;">
                        <h3 style="color:#ff9ff3;">Time Hand</h3>
                        <p><strong>Role:</strong> Inspect the next Hour Card and change the order in which cards are drawn.</p>
                        <p><strong>Passive — <img class="rules-inline-icon" src="assets/icons/game-icons/all-seeing-eye.svg" alt="" aria-hidden="true">Deck Preview:</strong> Each turn, automatically reveals the number, age, and Precious (★) status of the top Hour Card. Costs no MP. The preview is unavailable while abilities are sealed.</p>
                        <p><strong>Active — Move Top Card to Bottom:</strong> Before bidding, move the top Hour Card to the bottom of the deck. Up to twice per turn: 1 MP for the first use and 2 MP for the second (3 MP total).</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #f368e0;">
                        <h3 style="color:#f368e0;">Minute Hand</h3>
                        <p><strong>Role:</strong> Change to an adjacent clock position after claiming an Hour Card.</p>
                        <p><strong>Active — Adjacent Move (2 MP):</strong> After claiming and placing an Hour Card, move clockwise or counter-clockwise to an immediately adjacent space containing an Hour Card.</p>
                        <p><strong>Restrictions:</strong> Costs a fixed 2 MP in all modes. The clock face must contain at least as many Hour Cards as there are players. Empty spaces cannot be skipped; 12 and 1 are adjacent. An occupied destination does not add an MP cost.</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #00d2d3;">
                        <h3 style="color:#00d2d3;">Second Hand</h3>
                        <p><strong>Role:</strong> Delay the choice of the Minute Card to play, or swap the played value between 1 and 60 when eligible.</p>
                        <p><strong>Active — Double-Card Ambush:</strong> Commit 2 Minute Cards face-down, then choose one after other players reveal; the unselected card returns to hand. Costs 3 MP in 5P/4P and 2 MP in 3P.</p>
                        <p><strong>Active — 1 / 60 Swap (1 MP):</strong> If 1 has already been played this game, play a held 60 as 1; if 60 has already been played, play a held 1 as 60.</p>
                        <p><strong>Restrictions:</strong> The swap requires the corresponding card in hand, at least 1 MP, and no other special ability used during the current turn.</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #feca57;">
                        <h3 style="color:#feca57;">Time Sin (4P / Standard 5P / 5P Angel)</h3>
                        <p><strong>Role:</strong> Stays off the clock face by default; enters selectively via Pull Devour, seals abilities, or discards face-down to build MP.</p>
                        <p><strong>No Shield &amp; Penalty:</strong> No Shield; starting MP equals starting GP with a fixed MP cap of starting GP + 2 (floor 0, unchanged mid-game). Any penalty deducts 2 MP (min 0, no GP loss). Hour Cards won without Pull Devour are removed from the game without placing Time Sin on the clock.</p>
                        <p><strong>Active — Pull Devour (2 MP):</strong> Before bidding (mutually exclusive with Seal / Skip-Bid Discard). If Time Sin wins an Hour Card, the card enters the clock, Time Sin moves there, Phase 5 penalizes the nearest target, and Time Sin leaves the clock after Phase 5 (Hour Card stays); if missed, reverts to default penalty and refunds all MP spent.</p>
                        <p><strong>Active — Seal (3 MP, 1-turn CD):</strong> Before bidding, seal other roles' special abilities for this turn; enters a 1-turn cooldown after a successful cast (resets between games).</p>
                        <p><strong>Active — Skip-Bid Discard (+1 MP):</strong> After 2 Hour Cards are revealed and before bidding (mutually exclusive with Pull Devour / Seal). Only Time Sin skips this turn's bid, discards 1 Minute Card face-down, and gains +1 MP (up to starting GP + 2 cap); all other players bid normally.</p>
                        <p><strong>Passive — Starvation:</strong> If no Time Demon is devoured during a game, lose 2 GP from that game's score (min 0, never ejected, no Time Demon special win).</p>
                        <p><strong>Personal Mission — Total Hunt (5P):</strong> By the end of Game 2/3/4, have every Time Demon in the lineup devoured at least once for +6/+4/+2 points. This means 3 Time Demons in Standard 5P and 2 in 5P Angel.</p>
                        <p><strong>4P Rule:</strong> At the start of each game, discard either the lowest- or highest-value Minute Card from Time Sin's hand.</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #7bed9f;">
                        <h3 style="color:#7bed9f;">The Cursed One (5P)</h3>
                        <p><strong>Role:</strong> Lock Precious Hour Cards for a personal mission and use Shield to protect eligible Time Demons.</p>
                        <p><strong>Shield:</strong> Starts and refills to <code>max(GP, 1)</code> with no upper limit. Penalties and protection each remove 2 Shield; when Shield reaches 0 or below, lose 1 GP and refill based on the new GP.</p>
                        <p><strong>Active — Shield Up (3 MP):</strong> Before bidding, gain +2 Shield. Once per turn.</p>
                        <p><strong>Active — Protect Time Demon:</strong> Before penalty resolution, if a Time Demon with 0 GP is about to be penalized on a locked Precious Hour Card space (regardless of distance from the Cursed One) and has no available Young Demon defense, the Cursed One may spend 2 Shield to take that penalty instead. Each successful protection grants +1 point.</p>
                        <p><strong>Passive — Precious Card Lock:</strong> When the Cursed One moves to a space containing a Precious Hour Card (★), that card is permanently locked and is not removed during turn cleanup.</p>
                        <p><strong>Personal Mission — Memory Lock:</strong> Lock 12 Precious Cards by the end of Game 2/3/4 for +6/+4/+2 points. If fewer than 12 are locked by the end of Game 5, lose 2 points for each missing card.</p>
                    </div>
                    <div class="rules-detail-card" style="border-left:4px solid #d6f5ff;">
                        <h3 style="color:#d6f5ff;">Angel (5P Angel lineup only)</h3>
                        <p><strong>Role:</strong> An asymmetric role that trades open information for tactical mobility and converts sacrificed GP into points, with no permanent Shield.</p>
                        <p><strong>Resources &amp; Normal Penalty:</strong> MP cap is fixed at starting GP × 2 and begins full (unchanged by GP loss). Normal Phase 5 penalties deduct 1 MP (min 0) instead of GP. Gain 1 MP when obtaining a Precious Hour Card.</p>
                        <p><strong>Open Bid:</strong> Plays 1 Minute Card face up first each round; all other players view it before bidding secretly.</p>
                        <p><strong>Active — Guardian (1 MP + 1 GP):</strong> Before penalty resolution, if a Time Demon or the Cursed One on the same space is about to be penalized (any GP, no available Young Demon defense), spend 1 MP and 1 GP to spare them (decides before Cursed One; max 1 save per round, no bonus point).</p>
                        <p><strong>Active — Flight (1 MP):</strong> When finishing last in the Minute Card clash, after Phase 5 penalties and before round end, move 1 space clockwise to a non-penalty space that still holds an Hour Card (does not trigger card locking; once per round).</p>
                        <p><strong>Passive Awakening:</strong> Once both Time Demons evolve, permanently inherits the unchosen 3rd hand across games (Hour Hand: Peek + Shift Top; Minute Hand: counter-clockwise &amp; ±2 jump Flight; Second Hand: Open/Secret bid toggle + 1/60 swap).</p>
                        <p><strong>Inverted Scoring &amp; Seal:</strong> At game end, total deducted GP converts to score at 1:1 (counted even if martyred). While Time Sin's Seal is active, Flight, Guardian, and Awakening abilities are sealed.</p>
                    </div>
                </div>
            `,
            detailed_scoring: `
                <div class="rules-detail-card">
                    <h3>Penalty Resolution &amp; Shields</h3>
                    <ul>
                        <li><strong>Default Target:</strong> The player on the highest-numbered clock position takes the penalty (all tied players suffer together), even while Time Sin is off the clock face.</li>
                        <li><strong>Pull Devour Target:</strong> When Pull Devour is activated and Time Sin wins an Hour Card, the player at the shortest circular distance from Time Sin takes the penalty, and Time Sin leaves the clock after Phase 5; if missed, reverts to default target and refunds MP.</li>
                        <li><strong>Shields &amp; Deductions:</strong> Cursed One deducts 2 Shield first (<code>max(GP, 1)</code> uncapped, breaking at <code>&le; 0</code> to lose 1 GP and refill). Time Sin has no Shield and loses 2 MP on any penalty (min 0, no GP loss). Time Demons lose 1 GP directly.</li>
                    </ul>
                </div>
                <div class="rules-detail-card">
                    <h3>Hand Rotation, Catch-up &amp; Tiebreakers</h3>
                    <ul>
                        <li><strong>Hand Rotation:</strong> Each game rotates the initial Minute Card hands and starting GP clockwise for fairness.</li>
                        <li><strong>Catch-up Card (3P Game 3 / 4P Game 4):</strong> If there is a single lowest-scoring Time Demon, they draw 1 random extra card from the unused Minute Deck. Tied lowest scores receive nothing.</li>
                        <li><strong>Tiebreakers:</strong> Pure Bidding breaks ties by fewer devourings, then highest single-game GP.</li>
                    </ul>
                </div>
            `,
            detailed_faq: `
                <div class="rules-detail-card">
                    <h3>Quick FAQ</h3>
                    <ul>
                        <li><strong>Q: Am I devoured immediately at 0 GP?</strong><br>No. At 0 GP you are still alive; you are devoured only when taking another unshielded hit (dropping below 0).</li>
                        <li><strong>Q: Why is Second Hand 1 / 60 Swap disabled?</strong><br>The target card (1 or 60) must already be in this game's card history, you must hold the opposite card, have &ge; 1 MP, and not be Sealed.</li>
                        <li><strong>Q: Does Time Sin's score count for the 4P Catch-up Card?</strong><br>No. Only the 3 Time Demons are compared for the sole lowest score.</li>
                    </ul>
                </div>
            `,
            quick_sheet_title: 'Quick Rules Cheat Sheet',
            quick_sheet_close: 'Close Cheat Sheet',
            sheet_bid_title: 'Bidding & Movement',
            sheet_bid_desc: 'Flip 2 Hour cards each round; top 2 minute bids claim Hour cards and move to clock spots, others stay safe.',
            sheet_penalty_title: 'Execution & Penalty',
            sheet_penalty_desc: 'Highest clock spot (or closest to Sin) faces execution; demons lose GP directly, Cursed loses shield first, Time Sin loses 2 MP.',
            sheet_roles_title: '6 Role Profiles',
            sheet_roles_desc: 'Demons (evolve) / Hour (decktop) / Min (hop) / Sec (pick 2) / Sin (hunt) / Cursed (lock precious).',
            sheet_evo_title: 'Demon Evolution',
            sheet_evo_desc: 'Any of 4 recipes (Timeless Life / Journey Excerpt / Long Career / Cherished Stars) to evolve into Hour, Minute, or Second Hand.'
        }
    };
})();
