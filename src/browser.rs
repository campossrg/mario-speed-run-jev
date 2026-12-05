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

    pub fn scripted_jump(&self) -> bool {
        scripted_action(&self.0).jump_pressed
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
        self.0
            .course
            .platforms()
            .iter()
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
