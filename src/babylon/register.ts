import { RegisterStandardEngineExtensions } from '@babylonjs/core/Engines/engineRegistration.pure';
import { RegisterStandardMaterial } from '@babylonjs/core/Materials/standardMaterial.pure';

/**
 * The app imports the `.pure` modules of Babylon, which can be tree-shaken because importing them does
 * nothing by itself. What Babylon needs at runtime has to be switched on here. When something is missing,
 * Babylon says so in the console: "... needs to be imported before".
 */
export const registerBabylon = () => {
  RegisterStandardEngineExtensions();
  RegisterStandardMaterial();
};
