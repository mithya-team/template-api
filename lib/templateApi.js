/* eslint-disable guard-for-in */
const _ = require('lodash')
const path = require('path')
const fs = require('fs')
/**
 *
 * @param {app} app Loopback's app instance 
 * @return {TemplateApi} TemplateApi instance
 */
function TemplateApi(app) {
    if (!(this instanceof TemplateApi)) {
        return new TemplateApi(app)
    }
    this.app = app
    this.defaultConfig = require('./templates/default.json')
    this.defaultCommConfig = require('./templates/communicationDefaults.json')
    this.templateApiConfig = require('./templateApiConfig.json')
}

TemplateApi.prototype.setup = async function (
    {
        dataSource = 'db',
        templateSettingModel = 'TemplateSetting',
        templateModel = 'Template',
        defaultConfig,
        defaultCommConfig,
        templateApiConfig
    }) {
    const App = this.app
    const Template = _.get(this.app, `models.${ templateModel }`, require('./index').Template)
    const TemplateSetting = _.get(this.app, `models.${ templateSettingModel }`, require('./index').TemplateSetting)
    if (!Template) {
        return Promise.reject(
            new Error(`Template model has not been setup.`)
        )
    }
    if (!TemplateSetting) {
        return Promise.reject(
            new Error(`TemplateSetting model has not been setup.`)
        )
    }
    defaultConfig = defaultConfig || this.defaultConfig
    defaultCommConfig = defaultCommConfig || this.defaultCommConfig
    Template.templateApiConfig = templateApiConfig || this.templateApiConfig
    replaceFiles(defaultConfig)
    if (!App.models[Template.definition.name]) {
        App.model(Template, { dataSource, public: true })
    }
    await Template.createFromDefault(defaultConfig)
    if (!App.models[TemplateSetting.definition.name]) {
        App.model(TemplateSetting, { dataSource, public: true })
    }
    // await CommSettings.createFromDefault(defaultCommConfig)
}
const replaceFiles = async function (defaultConfig) {
    for (const template of defaultConfig) {

        const templateData = template.templateData

        if (templateData) {

            for (const t in templateData) {
                if (typeof templateData[t] !== 'string') continue
                if (templateData[t].indexOf('{{$file:') > -1) {
                    const eIndex = templateData[t].indexOf('}')
                    const fPath = templateData[t].slice(8, eIndex)
                    try {
                        templateData[t] = fs.readFileSync(path.resolve(fPath), 'utf-8')
                    } catch (error) {
                        return Promise.reject(
                            new Error(`${ path.resolve(fPath) } not found.`)
                        )
                    }
                }
            }

        }
    }
}
TemplateApi.prototype.setMessageProvider = function (cbFn) {
    if (typeof cbFn !== 'function') {
        return Promise.reject(
            new Error(`cbFn must be a function.`)
        )
    }
    this.messageProvider = {}
    this.messageProvider.send = cbFn
    const Template = _.get(this.app, `models.Template`, false)
    if (!Template) {
        return Promise.reject(
            new Error(`Template model not setup.`)
        )
    }
    Template.messageProvider = this.messageProvider
}

module.exports = TemplateApi