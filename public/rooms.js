// Sample rooms. The 3D camera is matched to each photo:
// - `horizon`: eye level as a fraction of the photo height
// - `cameraHeightIn`: how high the lens sat above the floor
// - `focalMm`: 35mm-equivalent focal length (sets the field of view)
// Calibrated against things of known size in each photo (wall height,
// mantel, door, window sills).
// `sun` is the direction the main light comes from (x right, y up, z towards
// the camera), for the shadows.
// `slots` lists, per category, where "Style this room" places pieces as
// [x, y, yaw]: where the front of the piece meets the floor in the photo,
// and its rotation in degrees (0 faces the camera, positive turns it right).
// A category with two spots gets a matching pair.
export const SAMPLE_ROOMS = [
  {
    id: "warm-living",
    label: "Warm living room",
    src: "rooms/warm-living.jpg",
    horizon: 0.33,
    cameraHeightIn: 52,
    focalMm: 24,
    sun: [-1, 0.9, 0.3],
    slots: {
      Sofa: [[0.47, 0.68, 0]],
      "Accent chair": [[0.15, 0.93, 40], [0.77, 0.85, -35]],
    },
    credit: { author: "Paulo O", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Mostly_Empty_Living_Room_(30977076047).jpg" },
  },
  {
    id: "fireplace",
    label: "Fireplace room",
    src: "rooms/fireplace.jpg",
    horizon: 0.25,
    cameraHeightIn: 58,
    focalMm: 24,
    sun: [0.3, 1.2, 0.8],
    slots: {
      "Accent chair": [[0.22, 0.72, 45], [0.78, 0.72, -45]],
    },
    credit: { author: "Ryan Snyder", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Room_with_fireplace_-_after.jpg" },
  },
  {
    id: "bright-corner",
    label: "Bright corner",
    src: "rooms/bright-corner.jpg",
    horizon: 0.26,
    cameraHeightIn: 56,
    focalMm: 24,
    sun: [0.4, 0.8, -1],
    // A conversation corner: a pair of chairs.
    slots: {
      "Accent chair": [[0.3, 0.83, 35], [0.72, 0.83, -35]],
    },
    credit: { author: "aismallard", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Empty_apartment_room_with_corner_windows.jpg" },
  },
];

// Used for photos the visitor uploads, until they adjust the sliders.
export const UPLOAD_DEFAULTS = {
  horizon: 0.36,
  cameraHeightIn: 54,
  focalMm: 26,
  sun: [-0.5, 1, 0.6],
  slots: {
    Sofa: [[0.5, 0.7, 0]],
    "Accent chair": [[0.15, 0.92, 45], [0.85, 0.92, -45]],
  },
};
