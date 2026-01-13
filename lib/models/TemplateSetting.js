const _ = require('lodash')
module.exports = (TemplateSetting) => {
    TemplateSetting.createFromDefault = async function (settings) {
        return await TemplateSetting.upsertWithWhere({
            slug: settings.slug || 'defaultTemplateSetting'
        }, settings)
    }
    TemplateSetting.observe('before save', async (ctx) => {
        const instance = ctx.instance || ctx.data;
        instance.modified = true
        const userId = _.get(ctx, `options.accessToken.userId`, false)
        if (userId) {
            instance.userId = userId
        }
    })
    TemplateSetting.beforeRemote('find', async function (ctx) {
        const openToAll = _.get(TemplateSetting, `app.models.Template.templateApiConfig.openToAll`, false)
        if (openToAll) {
            return
        }
        let userId;
        if (ctx.req.accessToken) {
            userId = ctx.req.accessToken.userId
        }

        if (userId) {
            const where = {
                or: [
                    { userId },
                    { system: true }
                ]
            }
            ctx.args.filter = ctx.args.filter || {}
            ctx.args.filter.where = _.omit(ctx.args.filter.where, ['id'])
            ctx.args.filter.where = { ...ctx.args.filter.where, ...where }
        } else {
            return Promise.reject(
                new Error(`Invalid userId cannot use find.`)
            )
        }
    })
    return TemplateSetting
}