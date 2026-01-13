module.exports = {

    "extends": "google",
    "env": {
        "browser": true,
        "commonjs": true,
        "es6": true,
        "node": true
    },
    "parserOptions": {
        "ecmaVersion": 2018
    },
    "rules": {

        "indent": ["error", 4, { "SwitchCase": 1 }],
        "semi": "off",
        "space-before-function-paren": "off",
        "eol-last": "off",
        "object-curly-spacing": "off",
        "no-trailing-spaces": "off",
        "padded-blocks": "off",
        "max-len": "off",
        "comma-dangle": "off"
    }



};