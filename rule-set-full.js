const fs = require('fs');

function find(list) {
    const keys = Object.keys(list);
    let domains = new Array();

    keys.forEach(key => {
        list[key].forEach(value => {
            domains.push(value);
        });
    })

    domains.sort();

    return domains;
}

try {
    if (!fs.existsSync('rule-set-full')) {
        fs.mkdirSync("rule-set-full");
    }

    const streamList = JSON.parse(fs.readFileSync('stream.list.json', 'utf8'));
    for (const key in streamList) {
        if (Object.prototype.hasOwnProperty.call(streamList, key)) {
            filteredDomains = find(streamList[key]);

            const output = {
                version: 2,
                rules: [
                    {
                        domain_suffix: filteredDomains
                    }
                ]
            };

            let filename = key.replaceAll('?', 'misc').replaceAll(' ', '-').toLowerCase();
            fs.writeFileSync("rule-set-full/" + filename + ".json", JSON.stringify(output, null, 2));
            console.log('Successfully generated ' + filename);
        }
    }
} catch (error) {
    console.error('Error processing stream.list.json:', error);
    process.exit(1);
}