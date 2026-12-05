//! Thin WebAssembly adapter: keyboard and drawing stay in JavaScript.

use super::{Action, Course, Game, Horizontal, RunStatus, controller::scripted_action, jump_reach};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct BrowserGame(Game);

#[wasm_bindgen]
impl BrowserGame {
    #[wasm_bindgen(constructor)]
    pub fn new(course: Course) -> Self {
        Self(Game::new(course))
    }

    pub fn step(&mut self, horizontal: Horizontal, jump_pressed: bool) {
        self.0.step(Action {
            horizontal,
            jump_pressed,
        });
    }

    /// One stable input code: idle/right/left times two, plus the jump bit.
    pub fn scripted_input(&self) -> u8 {
        let action = scripted_action(&self.0);
        let direction = match action.horizontal {
            Horizontal::Idle => 0,
            Horizontal::MoveRight => 1,
            Horizontal::MoveLeft => 2,
        };
        direction * 2 + u8::from(action.jump_pressed)
    }

    pub fn velocity(&self) -> Vec<i32> {
        vec![self.0.horizontal_delta, self.0.vertical_velocity]
    }

    pub fn shortcut_opened(&self) -> bool {
        self.0.unlocked_gate
    }

    pub fn coins(&self) -> u32 {
        self.0.coins()
    }

    pub fn checkpoint_reached(&self) -> bool {
        self.0.checkpoint_reached()
    }

    pub fn retry_checkpoint(&mut self) -> bool {
        self.0.retry_checkpoint()
    }

    /// id, kind, current x and y, active/vulnerable flag.
    pub fn objects(&self) -> Vec<i32> {
        let game = &self.0;
        let mut objects = Vec::new();
        for (i, object) in game.course.objects().iter().copied().enumerate() {
            if game.done(i) || (object.kind == crate::campaign::GATE && game.unlocked_gate) {
                continue;
            }
            let (x, y) = object.position(game.ticks());
            objects.extend([
                i as i32,
                object.kind,
                x,
                y,
                i32::from(object.active(game.ticks())),
            ]);
        }
        if let Some(x) = game.course.checkpoint() {
            let y = game.platform_at(x).map_or(0, |p| p.y);
            objects.extend([-1, 9, x, y, i32::from(game.checkpoint_reached())]);
        }
        objects
    }

    pub fn encounter(&self) -> Vec<i32> {
        let Some((id, object)) = self.0.next_encounter(6) else {
            return Vec::new();
        };
        let (x, y) = object.position(self.0.ticks());
        let mut data = vec![
            id as i32,
            object.kind,
            x,
            y,
            i32::from(object.active(self.0.ticks())),
        ];
        for tick in (self.0.ticks() + 1)..=(self.0.ticks() + 9) {
            let (x, y) = object.position(tick);
            data.extend([x, y, i32::from(object.active(tick))]);
        }
        data
    }

    /// Preview on a cloned game, so drawing never changes the real simulation.
    pub fn preview_auto(&self) -> Vec<i32> {
        let mut probe = self.0.clone();
        let mut points = vec![probe.player_x(), probe.player_y()];
        for _ in 0..8 {
            let action = scripted_action(&probe);
            probe.step(action);
            points.extend([probe.player_x(), probe.player_y()]);
            if probe.status() != RunStatus::Playing {
                break;
            }
        }
        points
    }

    pub fn preview(&self, inputs: &[u8]) -> Vec<i32> {
        let mut probe = self.0.clone();
        let mut points = vec![probe.player_x(), probe.player_y()];
        for &input in inputs.iter().take(20) {
            let horizontal = match input / 2 {
                1 => Horizontal::MoveRight,
                2 => Horizontal::MoveLeft,
                _ => Horizontal::Idle,
            };
            probe.step(Action {
                horizontal,
                jump_pressed: input % 2 == 1,
            });
            points.extend([probe.player_x(), probe.player_y()]);
            if probe.status() != RunStatus::Playing {
                break;
            }
        }
        points
    }

    pub fn reset(&mut self) {
        self.0.reset();
    }

    pub fn player_x(&self) -> i32 {
        self.0.player_x()
    }

    pub fn player_y(&self) -> i32 {
        self.0.player_y()
    }

    pub fn is_grounded(&self) -> bool {
        self.0.is_grounded()
    }

    pub fn distance_to_gap(&self) -> Option<i32> {
        self.0.distance_to_gap()
    }

    pub fn status(&self) -> RunStatus {
        self.0.status()
    }

    pub fn ticks(&self) -> u32 {
        self.0.ticks()
    }

    /// Inclusive left edge, right edge, and height for each platform.
    pub fn platform_bounds(&self) -> Vec<i32> {
        (0..self.0.course.platforms().len())
            .filter_map(|index| self.0.platform(index))
            .flat_map(|platform| [platform.left, platform.right, platform.y])
            .collect()
    }

    pub fn finish_x(&self) -> i32 {
        self.0.course.finish_x()
    }

    /// Gap index, landing bounds, heights and horizontal reach at landing height.
    pub fn gap_geometry(&self) -> Vec<i32> {
        let Some(index) = self.0.gap_index() else {
            return Vec::new();
        };
        let platforms = self.0.course.platforms();
        let takeoff = &platforms[index];
        let landing = &platforms[index + 1];
        vec![
            index as i32,
            landing.left,
            landing.right,
            takeoff.y,
            landing.y,
            jump_reach(landing.y - takeoff.y),
        ]
    }
}
