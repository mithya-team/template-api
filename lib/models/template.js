/* eslint-disable guard-for-in */
const ejs = require('ejs')
const _ = require('lodash')
const faker = require('faker')
const htmlToText = require('html-to-text')
const HTTP_STATUS_CODES = require('http-status-codes')
const err = (code = 500, message) => {
    const error = new Error(message)
    error.statusCode = code
    error.name = undefined
    return error
}
module.exports = (Template) => {
    const TemplateSetup = Template.setup

    Template.createFromDefault = async function (defaultTemplates) {
        const flows = _.get(Template, `templateApiConfig.templateConfiguration`, false)

        Template.validatesInclusionOf('flow', { in: Object.keys(flows) });
        for (const template of defaultTemplates) {
            try {
                const [templateInstance] = await Template.find({
                    where: {
                        and: [
                            // { name: template.name || '' },
                            { system: true },
                            { channel: template.channel || '' },
                            { flow: template.flow || '' }
                        ]
                    }
                })
                if (!templateInstance || (templateInstance && !templateInstance.modified)) {
                    const modelName = Template.modelName
                    const modelId = templateInstance && templateInstance.id;
                    Template.getDataSource().connector.connect((err, db) => {
                        const dbCollection = db.collection(modelName);
                        if (modelId) {
                            const unset = {}
                            const persist = _.omit(templateInstance.toJSON(), ['id', 'created'])
                            for (const key in persist) {
                                if (!template[key]) {
                                    unset[key] = 1
                                }
                            }
                            dbCollection.updateOne({ _id: modelId }, { '$unset': unset, '$set': template });
                            // }
                        } else {
                            dbCollection.insertOne({ ...template, created: new Date() })
                        }
                    });
                }
            } catch (error) {
                console.log(error)
            }
        }


    }

    Template.getRequiredFields = async (where = {}, fields = {}) => {
        const [templateInstance] = await Template.find({
            where,
            limit: 1
        })
        if (!templateInstance) {
            return Promise.reject(
                err(404, 'Invalid template filter.')
            )
        }
        const channel = templateInstance.channel
        let requiredFields;
        let templateFields = _.get(Template, `templateApiConfig.templateConfiguration.${ templateInstance.flow }.fields`, false)
        const defaultFlowFields = _.get(Template, `templateApiConfig.templateConfiguration.defaultFlow.fields`, false)
        if (defaultFlowFields) {
            templateFields = _.unionBy(defaultFlowFields, templateFields, 'value') // [...defaultFlowFields, ...templateFields]
        }
        if (templateFields) {
            requiredFields = templateFields.map((item) => {
                if (item.isRequired) {
                    return item.value
                }
            })
            requiredFields = requiredFields.filter((i) => i)
        } else {
            return Promise.reject(
                err(HTTP_STATUS_CODES.BAD_REQUEST, `template fields not found for ${ templateInstance.name } ${ templateInstance.flow } ${ channel }`)
            )
        }
        const incomingFields = Object.keys(fields)

        const intersectedFields = _.intersection(_.toArray(incomingFields), requiredFields) || []

        if (intersectedFields.length !== requiredFields.length) {
            return Promise.reject(
                err(HTTP_STATUS_CODES.BAD_REQUEST, `[${ requiredFields.join() }] fields are required.`)
            )
        }
    }

    Template.generateTemplate = async function (id, fields = {}, mockData = {}) {

        const templateInstance = await Template.findById(id)
        if (!templateInstance) {
            return Promise.reject(
                err(404, 'Invalid template id.')
            )
        }
        const rootConfig = _.get(Template, `templateApiConfig`, false)
        const nrgValue = rootConfig.nrgValue;
        const channel = templateInstance.channel
        let templateFields;
        let requiredFields;
        
        const templateFlow = templateInstance.flow
        if (!templateFlow) {
            return Promise.reject(
                err(HTTP_STATUS_CODES.BAD_REQUEST, `Invalid templateFlow`)
            )
        }
        templateFields = _.get(Template, `templateApiConfig.templateConfiguration.${ templateFlow }.fields`, false)
        const defaultFlowFields = _.get(Template, `templateApiConfig.templateConfiguration.defaultFlow.fields`, false)
        if (defaultFlowFields) {
            templateFields = _.unionBy(defaultFlowFields, templateFields, 'value') // [...defaultFlowFields, ...templateFields]

        }
        if (templateFields) {
            requiredFields = templateFields.map((item) => {
                if (item.isRequired) {
                    return item.value
                }
            })
            requiredFields = requiredFields.filter((i) => i)
        } else {
            return Promise.reject(
                err(HTTP_STATUS_CODES.BAD_REQUEST, `template fields not found for ${ templateInstance.name } ${ templateFlow } ${ channel }`)
            )
        }
        
        templateFields = templateFields.map((item) => {
            return [item.value, item.default || ((nrgValue === '' ? ' ' : nrgValue) || 'UNKNOWN'), item.type]
        })

        const templateJSON = templateInstance.templateData;
        const enabledDynamicTemplates = templateInstance.dynamicAttachments || {};
        if (templateInstance && !templateJSON) {
            return Promise.reject(
                err(HTTP_STATUS_CODES.NOT_FOUND, `${ id } does not have templateData`)
            )
        }
        const incomingFields = Object.keys(fields)

        const intersectedFields = _.intersection(_.toArray(incomingFields), requiredFields) || []

        if (intersectedFields.length !== requiredFields.length) {
            return Promise.reject(
                err(HTTP_STATUS_CODES.BAD_REQUEST, `[${ requiredFields.join() }] fields are required.`)
            )
        }

        for (const tField of templateFields) {
            const keyName = tField[0]
            let defaultValue = tField[1]
            const fieldType = tField[2];
            if (fieldType === 'attachment' && enabledDynamicTemplates[keyName] !== true) {
                continue;
            }
            if (!incomingFields.includes(keyName)) {
                if (!_.isEmpty(defaultValue)) {
                    if (defaultValue.indexOf('-f') > -1) {
                        defaultValue = defaultValue.replace('-f', '').trim().split('.')
                        let method = faker;
                        for (const i of defaultValue) {
                            method = method[i]
                        }
                        defaultValue = (typeof method === 'function' && method()) || ((nrgValue === '' ? ' ' : nrgValue) || 'UNKNOWN')

                    } else if (defaultValue.indexOf('-m') > -1) {
                        defaultValue = defaultValue.replace('-m', '').trim().split('.')
                        /*
                            Model.methodName
                        */
                        const model = Template.app.models[defaultValue.shift()]
                        const methodString = defaultValue.join('.')
                        let method = model;
                        for (const i of defaultValue) {
                            method = method[i]
                        }
                        defaultValue = typeof method === 'function' && await method({ ...mockData, ...templateJSON, fields, id, templateJSON })
                        if (!defaultValue) {
                            return Promise.reject(
                                err(`Invalid method '${ model }.${ methodString }'.`)
                            )
                        }
                    }
                    fields[keyName] = { value: defaultValue }
                } else {
                    fields[keyName] = { value: ((nrgValue === '' ? ' ' : nrgValue) || 'UNKNOWN') }
                }
            } else {
                fields[keyName] = { value: fields[keyName] }
            }
        }

        const dataMapping = {};

        for (const keyName in fields) {
            dataMapping[keyName] = (fields[keyName] && fields[keyName].value) || '';
        }

        for (const prop in templateJSON) {
            if (typeof templateJSON[prop] === 'string') {
                try {
                    // iteration for nested fields
                    let prev = true;
                    let now = false;
                    while (true) {
                        if (now === prev) break;
                        prev = templateJSON[prop];
                        templateJSON[prop] = ejs.render(templateJSON[prop], dataMapping);
                        templateJSON[prop] = templateJSON[prop].replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                        now = templateJSON[prop];
                    }

                } catch (error) {
                    console.error(error)
                }

                try {
                    if (prop === 'html') {
                        // replace special footer
                        templateJSON[prop] = templateJSON[prop].replace('{{footer}}', dataMapping.footer)
                        templateJSON[prop] = templateJSON[prop].replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                        templateJSON[prop] = ejs.render(templateJSON[prop], dataMapping);
                        delete dataMapping['footer']
                        templateJSON['text'] = (htmlToText.fromString(templateJSON[prop])).trim();
                    }
                } catch (error) {
                    console.log(error)
                }
                // if (!templateJSON['text']) {
                //     return Promise.reject(
                //         err(404, `Template text is empty.`)
                //     )
                // }
                // for (const keyName in fields) {
                //     // templateJSON[prop] = templateJSON[prop].replace(`<%=${ keyName }}}`, fields[keyName].value)
                //     templateJSON[prop] = ejs.render(templateJSON[prop], data, options);

                // }

                // templateJSON
            }
        }

        return templateJSON

    }

    Template.getTemplateConfig = async function () {
        const _templateApiConfig = _.get(Template, `templateApiConfig.templateConfiguration`, false)
        const templateApiConfig = _.cloneDeep(_templateApiConfig)

        if (!templateApiConfig) {
            return Promise.reject(
                err(HTTP_STATUS_CODES.NOT_FOUND, `No template config found.`)
            )
        }
        const defaultFlow = _.get(templateApiConfig, `defaultFlow`, false)
        if (defaultFlow) {
            for (const templateFlow in templateApiConfig) {
                if (templateFlow !== 'defaultFlow') {
                    // templateApiConfig[templateFlow]
                    // templateApiConfig[templateFlow]['fields'] =

                    //     [...templateApiConfig[templateFlow]['fields'], ...defaultFlow['fields']]
                    templateApiConfig[templateFlow]['fields'] = _.unionBy(templateApiConfig[templateFlow]['fields'], defaultFlow['fields'], 'value')
                    templateApiConfig[templateFlow]['fields'] = templateApiConfig[templateFlow]['fields'].filter((conf) => conf.hidden !== true)
                }
                templateApiConfig[templateFlow]['fields'] = _.uniqBy(templateApiConfig[templateFlow]['fields'], 'value')
            }
        }
        // _.uniqBy(array, iteratee)
        return templateApiConfig
    }


    Template.setup = function (...args) {

        TemplateSetup.apply(this, args)
        Template = this
        Template.remoteMethod('getTemplateConfig', {
            returns: {
                arg: 'templateConfig',
                type: 'object',
                root: true
            },
            http: { verb: 'GET' }
        })

        Template.remoteMethod('generateTemplate', {
            accepts: [
                { arg: 'id', type: 'string', required: true },
                { arg: 'fields', type: 'object', required: false }
            ],
            returns: {
                arg: 'template',
                type: 'object',
                root: true
            },
            http: { verb: 'GET' }
        })
    }
    Template.setup()
    Template.observe('before save', async (ctx) => {
        const instance = ctx.instance || ctx.data;
        if (!ctx.isNewInstance) {
            instance.modified = true
        }
        if (instance['email'] && instance['email'].html) {
            instance['email'].text = htmlToText.fromString(instance['email'].html)
        }
        if (instance['channel'] === 'email') {
            if (instance.templateData) {
                if (!instance.templateData.subject) {
                    return Promise.reject(
                        err(404, 'Email subject is required.')
                    )
                }
            }
        }
        const userId = _.get(ctx, `options.accessToken.userId`, false)
        if (userId) {
            instance.userId = userId
        }

        // incorrect fields validation
        // await fieldsInvalidate(instance)


    });
    const fieldsInvalidate = async (instance) => {

        const flow = instance.flow

        if (flow) {
            let allowedFields = (await Template.getTemplateConfig())[flow]
            if (allowedFields && (allowedFields = allowedFields.fields)) {
                allowedFields = allowedFields.map((i) => i.value)
                const data = instance[`templateData`]
                for (const property in data) {
                    const matchee = data[property]
                    let matches = matchee.match(/<%=.*?%>/g)
                    matches = matches.map((i) => {
                        return i.slice(3).slice(0, -2).trim()
                    })
                    for (const incomingField of matches) {
                        if (allowedFields.indexOf(incomingField) === -1) {
                            // return Promise.reject(
                            throw err(HTTP_STATUS_CODES.BAD_REQUEST, `invalid field <%=${ incomingField }%>`)
                            // )
                        }
                    }
                }
            }
        }


    }
    Template.beforeRemote('find', async function (ctx) {
        const openToAll = _.get(Template, `templateApiConfig.openToAll`, false)
        if (openToAll) {
            return
        }
        let userId;
        if (ctx.req.accessToken) {
            userId = ctx.req.accessToken.userId
        }

        const where = {
            or: [
                { userId },
                { system: true }
            ]
        }
        ctx.args.filter = ctx.args.filter || {}
        ctx.args.filter.where = { ...ctx.args.filter.where, ...where }
    })

    return Template
}
