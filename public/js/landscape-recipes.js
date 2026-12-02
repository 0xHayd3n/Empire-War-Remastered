// Registered map-specific visuals. A recipe is opt-in until promoted at its
// visual/renderer gate. Published recipes default on without a new setting.
import { yavinRecipe } from './yavin-recipe.js';
import { tatooineRecipe } from './tatooine-recipe.js';
import { hothRecipe } from './hoth-recipe.js';
import { geonosisRecipe } from './geonosis-recipe.js';
import { nabooRecipe } from './naboo-recipe.js';
import { utapauRecipe } from './utapau-recipe.js';
import { dantooineRecipe } from './dantooine-recipe.js';

export const landRecipes = Object.freeze([yavinRecipe, tatooineRecipe, hothRecipe, geonosisRecipe, nabooRecipe, utapauRecipe, dantooineRecipe]);

export function defaultLandscapeOptions(recipes = landRecipes) {
  return Object.fromEntries(recipes.map(recipe => [recipe.option, recipe.release === true]));
}

export function selectStockLandscape(profile, edition, sourcePath) {
  if (profile !== 'stock') return undefined;
  const key = sourcePath?.toUpperCase().replaceAll('\\','/');
  return landRecipes.find(r => r.edition===edition && key===r.path);
}
