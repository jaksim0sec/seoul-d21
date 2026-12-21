export default function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyIntent = exports.InputState = exports.bindTouch = exports.bindKeyboardMouse = exports.CharacterConfig = exports.CharacterSystem = void 0;
var CharacterSystem_1 = require("./CharacterSystem");
Object.defineProperty(exports, "CharacterSystem", { enumerable: true, get: function () { return CharacterSystem_1.CharacterSystem; } });
var config_1 = require("./config");
Object.defineProperty(exports, "CharacterConfig", { enumerable: true, get: function () { return config_1.CharacterConfig; } });
var devices_1 = require("./input/devices");
Object.defineProperty(exports, "bindKeyboardMouse", { enumerable: true, get: function () { return devices_1.bindKeyboardMouse; } });
Object.defineProperty(exports, "bindTouch", { enumerable: true, get: function () { return devices_1.bindTouch; } });
var Intent_1 = require("./input/Intent");
Object.defineProperty(exports, "InputState", { enumerable: true, get: function () { return Intent_1.InputState; } });
Object.defineProperty(exports, "emptyIntent", { enumerable: true, get: function () { return Intent_1.emptyIntent; } });


}
