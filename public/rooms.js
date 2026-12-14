// Sample rooms. `horizon` is the camera's eye level as a fraction of the photo
// height and `cameraHeightIn` how high the camera sat; together they turn a
// product's real height in inches into pixels at any spot on the floor.
// Calibrated against things of known size in each photo (wall height, mantel,
// window sills).
// `slots` lists, per category, where "Style this room" places pieces as
// [x, base y]; a category with two spots gets a matching pair.
export const SAMPLE_ROOMS = [
  {
    id: "warm-living",
    label: "Warm living room",
    src: "rooms/warm-living.jpg",
    horizon: 0.33,
    cameraHeightIn: 52,
    slots: {
      Sofa: [[0.44, 0.68]],
      "Side table": [[0.2, 0.67]],
      "Floor lamp": [[0.86, 0.66]],
      "Accent chair": [[0.13, 0.9]],
      "Coffee table": [[0.47, 0.86]],
    },
    credit: { author: "Paulo O", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Mostly_Empty_Living_Room_(30977076047).jpg" },
  },
  {
    id: "fireplace",
    label: "Fireplace room",
    src: "rooms/fireplace.jpg",
    horizon: 0.25,
    cameraHeightIn: 58,
    slots: {
      "Floor lamp": [[0.11, 0.58]],
      "Side table": [[0.64, 0.6]],
      "Accent chair": [[0.21, 0.7], [0.8, 0.7]],
      "Coffee table": [[0.5, 0.78]],
    },
    credit: { author: "Ryan Snyder", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Room_with_fireplace_-_after.jpg" },
  },
  {
    id: "bright-corner",
    label: "Bright corner",
    src: "rooms/bright-corner.jpg",
    horizon: 0.26,
    cameraHeightIn: 56,
    // A reading corner: a front-facing sofa looks wrong against angled walls.
    slots: {
      "Floor lamp": [[0.56, 0.63]],
      "Side table": [[0.6, 0.72]],
      "Accent chair": [[0.38, 0.8]],
      Ottoman: [[0.5, 0.95]],
    },
    credit: { author: "aismallard", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Empty_apartment_room_with_corner_windows.jpg" },
  },
];

// Used for photos the visitor uploads, until they adjust the sliders.
export const UPLOAD_DEFAULTS = {
  horizon: 0.36,
  cameraHeightIn: 54,
  slots: {
    Sofa: [[0.5, 0.7]],
    "Side table": [[0.24, 0.7]],
    "Floor lamp": [[0.8, 0.68]],
    "Accent chair": [[0.15, 0.9]],
    "Coffee table": [[0.5, 0.88]],
  },
};
