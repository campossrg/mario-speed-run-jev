//! Thin WebAssembly adapter: keyboard and drawing stay in JavaScript.

use super::{
    Action, FINISH_X, Game, Horizontal, PLATFORMS, RunStatus, controller::scripted_action,
};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
#[derive(Default)]
pub struct BrowserGame(Game);

#[wasm_bindgen]
impl BrowserGame {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn step(&mut self, horizontal: Horizontal, jump_pressed: bool) {
        self.0.step(Action {
            horizontal,
            jump_pressed,
        });
    }

    pub fn step_scripted(&mut self) {
        let action = scripted_action(&self.0);
        self.0.step(action);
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
}

/// Inclusive left/right pairs, in the same world units as the player.
#[wasm_bindgen]
pub fn platform_bounds() -> Vec<i32> {
    PLATFORMS
        .iter()
        .flat_map(|platform| [platform.left, platform.right])
        .collect()
}

#[wasm_bindgen]
pub fn finish_x() -> i32 {
    FINISH_X
}

#[wasm_bindgen]
pub fn jump_reach() -> i32 {
    super::jump_reach()
}
