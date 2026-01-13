let loopback;
module.exports = (lb) => {
    if (!lb) {
        throw new Error(`Provide loopback object`)
    }
    loopback = lb
    setup()
    return require('./templateApi')
}

// eslint-disable-next-line require-jsdoc
function setup() {
    const DataModel = loopback.PersistedModel || loopback.DataModel;

    /**
 * 
 * @param {jsonFile} jsonFile 
 * @return {model} App model
 */
    function loadModel(jsonFile) {
        const modelDefinition = require(jsonFile);
        return DataModel.extend(modelDefinition.name, modelDefinition.properties, {
            relations: modelDefinition.relations
        });
    }

    const TemplateModel = loadModel('./models/template.json');
    module.exports.Template = require('./models/template')(TemplateModel);
    module.exports.Template.autoAttach = 'db';

    const TemplateSetting = loadModel('./models/TemplateSetting.json');
    module.exports.TemplateSetting = require('./models/TemplateSetting')(TemplateSetting);
    module.exports.TemplateSetting.autoAttach = 'db';

}