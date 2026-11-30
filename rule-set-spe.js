const fs = require('fs');

function find(list, includes = [], filters = []) {
    const keys = Object.keys(list);
    let domains = new Array();

    keys.forEach(key => {
        if (includes.length > 0) {
            for (let index = 0; index < includes.length; index++) {
                const include = includes[index];
                if (key == include) {
                    list[key].forEach(value => {
                        domains.push(value);
                    });
                }
            }
        } else if (filters.length > 0) {
            for (let index = 0; index < filters.length; index++) {
                const filter = filters[index];
                if (key != filter) {
                    list[key].forEach(value => {
                        domains.push(value);
                    });
                }
            }
        } else {
            list[key].forEach(value => {
                domains.push(value);
            });
        }
    })

    domains.sort();

    return domains;
}

function convert(list, group, includes = [], filters = []) {
    for (const key in list) {
        if (Object.prototype.hasOwnProperty.call(list, group)) {
            return find(list[group], includes, filters);
        } else {
            convert(list[key], group, includes, filters);
        }
    }
}

function ruleinfo(file, group, includes = [], filters = []) {
    let info = {
        file: file,
        group: group,
        includes: includes,
        filters: filters
    };

    return info
}

try {
    if (!fs.existsSync('rule-set-spe')) {
        fs.mkdirSync("rule-set-spe");
    }

    const streamList = JSON.parse(fs.readFileSync('stream.list.json', 'utf8'));

    let ruleinfos = [
        ruleinfo("hongkong", "Hong Kong Media", [], ["BiliBili", "HBO / Max"]),
        ruleinfo("taiwan", "Taiwan Media", [], ["BiliBili", "HBO / Max"]),
        ruleinfo("japan", "Japan Media", [], []),
        ruleinfo("singapore", "SouthEastAsia media", ["SG:meWATCH", "SG:StarHub"], []),
        ruleinfo("malaysia", "SouthEastAsia media", ["MY:sooka"], []),
    ];

    for (let index = 0; index < ruleinfos.length; index++) {
        const ruleinfo = ruleinfos[index];
        let filteredDomains = convert(streamList, ruleinfo.group, ruleinfo.includes, ruleinfo.filters);

        const output = {
            version: 2,
            rules: [
                {
                    domain_suffix: filteredDomains
                }
            ]
        };

        fs.writeFileSync("rule-set-spe/" + ruleinfo.file + ".json", JSON.stringify(output, null, 2));
        console.log('Successfully generated ' + ruleinfo.file);
    }
} catch (error) {
    console.error('Error processing stream.list.json:', error);
    process.exit(1);
}
