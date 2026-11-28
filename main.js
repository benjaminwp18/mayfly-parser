const START_YEAR_INPUT = document.getElementById('start-year-input');
const TXT_INPUT_AREA = document.getElementById('txt-input-area');
const CSV_OUTPUT_AREA = document.getElementById('csv-output-area');
const ERRORS_AREA = document.getElementById('errors-area');
const WARNINGS_AREA = document.getElementById('warnings-area');
const PARSE_BUTTON = document.getElementById('parse-button');

const DOWNLOAD_LINK = document.getElementById('download-link');
let downloadURL = null;

// These must match the `value` fields of the corresponding radio buttons
const CONDUCTIVITY_SETTINGS = {
    INCLUDE: 'include',
    PRINT_NA: 'na',
    EXCLUDE: 'exclude'
};

const CONVERSION_SETTINGS = {
    ONLY_CONVERTED: 'converted',
    BOTH: 'both',
    ONLY_OG: 'original'
};

const CSV_FLOAT_MISSING = 'NA';

const DATA_LABELS = {
    PARTICLES: 'p',
    SHALLOW_SOIL: 'v',
    DEEP_SOIL: 'V',
    TEMP_AND_HUMIDITY: 'TempRH:',
    SNOW_DEPTH: 'Snowdepth:',
    BATTERY: 'Battery:'
};

window.addEventListener('load', () => {
    START_YEAR_INPUT.value = new Date().getFullYear();
});

PARSE_BUTTON.addEventListener('click', () => {
    const year = parseInt(START_YEAR_INPUT.value);
    if (isNaN(year)) {
        alert('Specify your starting year as a four-digit integer (e.g. 2026)');
    }
    const parser = new Parser();

    CSV_OUTPUT_AREA.value = 'Starting to parse...';

    parser.parse(TXT_INPUT_AREA.value, year);

    ERRORS_AREA.value =
        `## ${parser.errors.length} ERRORS (cause the parser to skip part of the corresponding lines) ##\n` +
        parser.errors.map(e => e.message).join('\n');
    WARNINGS_AREA.value =
        `## ${parser.warnings.length} WARNINGS ##\n` +
        parser.warnings.map(w => w.message).join('\n');

    CSV_OUTPUT_AREA.value = parser.toCSV(new CSVExportSettings(
        document.querySelector('input[name="conversion"]:checked').value,
        document.querySelector('input[name="conductivity"]:checked').value
    ));

    updateDownloadURL(CSV_OUTPUT_AREA.value);
});

function updateDownloadURL(csvContents) {
    if (downloadURL !== null) {
        URL.revokeObjectURL(downloadURL);
    }

    DOWNLOAD_LINK.classList.remove('disabled');

    const csvBlob = new Blob([csvContents], { type: 'text/csv;charset=utf-8' });
    downloadURL = URL.createObjectURL(csvBlob);
    DOWNLOAD_LINK.href = downloadURL;
    DOWNLOAD_LINK.download = 'mayfly_data.csv';
}

/**
 * @param {!number} year the year to check
 * @returns {!boolean} true if the year is a leap year, false otherwise
 */
function isLeapYear(year) {
    const date = new Date(year, 1, 29);
    return date.getMonth() != 1 || date.getDate() != 29;
}

/**
 * @param {any} optional a value or null
 * @returns optional or "NA" if optional is null or undefined
 */
function orNA(optional) {
    if (optional === null || optional === undefined) {
        return 'NA';
    }
    return optional;
}

/**
 * @param {!number} value value to round
 * @param {!number} precision # decimal places to round to
 * @returns rounded value
 */
function round(value, precision) {
    var multiplier = Math.pow(10, precision || 0);
    return Math.round(value * multiplier) / multiplier;
}

class Reading {
    /**
     * @param {!Date} datetime the datetime when this reading was taken
     * @param {!string} station the station identifier at which this reading was taken (format: "AAA_M")
     * @param {?number} battery float battery voltage
     * @param {?number} particles float particles (umol/m2/s)
     * @param {?number} tempAir air temperature (C)
     * @param {?number} humidity humidity (%)
     * @param {?number} snowDepth snow depth (cm)
     * @param {?SoilReading} shallowSoil readings from shallow soil sensor
     * @param {?SoilReading} deepSoil readings from deep soil sensor
     */
    constructor(
        datetime, station=null, battery=null,
        particles=null, tempAir=null, humidity=null, snowDepth=null,
        shallowSoil=null, deepSoil=null
    ) {
        this.datetime = datetime;
        this.station = station;
        this.battery = battery;
        this.particles = particles;
        this.tempAir = tempAir;
        this.humidity = humidity;
        this.snowDepth = snowDepth;

        this.shallowSoil = shallowSoil === null ? new SoilReading() : shallowSoil;
        this.deepSoil = deepSoil === null ? new SoilReading() : deepSoil;
    }

    /**
     * Converts this reading's raw snow depth (mm) to true snow depth (cm)
     * @returns converted snow depth in cm, or null if raw snow depth was null/undef
     */
    convertedSnowDepth() {
        if (this.snowDepth === null || this.snowDepth === undefined || this.snowDepth >= 1604) {
            return null;
        }

        const snowDepthCM = round(-0.1 * this.snowDepth + 160.7, 1);

        // ...or here
        // if (snowDepthCM <= 0.3):
        //     return null
        // else:
        //     return snowDepthCM

        return snowDepthCM;
    }

    /**
     * @param {!CSVExportSettings} exportSettings
     * @returns this reading, represented as a CSV row with format similar to:
     * "AAA_M",2022,6,22,"13:00",2022-06-22 13:00:00,12.98,19.1,88.8,37.2011,3.7,14.2,16.3,0.287140771,0.341535988,NA,NA
     */
    toCSV(exportSettings) {
        const time = `${String(this.datetime.getHours()).padStart(2, '0')}:${String(this.datetime.getMinutes()).padStart(2, '0')}`;
        const month = String(this.datetime.getMonth() + 1);
        const day = String(this.datetime.getDate());
        const datetime = `${this.datetime.getFullYear()}-${month.padStart(2, '0')}-${day.padStart(2, '0')} ${time}:00`;
        const timeSection = `${this.datetime.getFullYear()},${month},${day},"${time}",${datetime}`;

        let snowDepth = '';
        let shallowVWC = '';
        let deepVWC = '';
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH || exportSettings.conversionSetting === CONVERSION_SETTINGS.ONLY_OG) {
            snowDepth += orNA(this.snowDepth);
            shallowVWC += orNA(this.shallowSoil.vwc);
            deepVWC += orNA(this.deepSoil.vwc);
        }
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH) {
            snowDepth += ',';
            shallowVWC += ',';
            deepVWC += ',';
        }
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH || exportSettings.conversionSetting === CONVERSION_SETTINGS.ONLY_CONVERTED) {
            snowDepth += orNA(this.convertedSnowDepth());
            shallowVWC += orNA(this.shallowSoil.convertedVWC());
            deepVWC += orNA(this.deepSoil.convertedVWC());
        }

        const basicReadingsSection = `${orNA(this.battery)},${orNA(this.tempAir)},${orNA(this.humidity)},${orNA(this.particles)},${snowDepth}`;

        let conductivity = '';
        if (exportSettings.conductivitySetting === CONDUCTIVITY_SETTINGS.INCLUDE) {
            conductivity = `,${orNA(this.shallowSoil.conductivity)},${orNA(this.deepSoil.conductivity)}`;
        }
        else if (exportSettings.conductivitySetting === CONDUCTIVITY_SETTINGS.PRINT_NA) {
            conductivity = ',NA,NA';
        }

        const soilSection = `${orNA(this.shallowSoil.temperature)},${orNA(this.deepSoil.temperature)},${shallowVWC},${deepVWC}${conductivity}`;

        return `"${this.station}",${timeSection},${basicReadingsSection},${soilSection}`;
    }
}

class SoilReading {
    /**
     * @param {?number} temperature soil temperature (C)
     * @param {?number} vwc volumetric water content (PPH)
     * @param {?number} conductivity electricial conductivity in uSiemens/cm
     */
    constructor(temperature=null, vwc=null, conductivity=null) {
        this.temperature = temperature;
        this.vwc = vwc;
        this.conductivity = conductivity;
    }

    /**
     * Converts this reading's volumetric water content to PPH
     * @returns converted VWC, or null if raw VWC was null/undef
     */
    convertedVWC() {
        if (this.vwc === null || this.vwc === undefined) {
            return null;
        }

        return round(0.0003879 * this.vwc - 0.6956, 9);
    }
}

class ParseWarning {
    /**
     * @param {!number} lineIdx log line index (0-indexed) where this warning occurred
     * @param {!string} lineContents text contents of the line where this warning occurred
     * @param {!string} message warning message
     */
    constructor(lineIdx, lineContents, message) {
        this.lineIdx = lineIdx;
        this.message = `Line #${lineIdx + 1}: ${message}\t(line contents: "${lineContents}")`;
    }
}

class ParseError extends Error {
    /**
     * @param {!number} lineIdx log line index (0-indexed) where this error occurred
     * @param {!string} lineContents text contents of the line where this error occurred
     * @param {!string} message error message
     */
    constructor(lineIdx, lineContents, message = "", ...args) {
        super(message, ...args);
        this.lineIdx = lineIdx;
        this.message = `Line #${lineIdx + 1}: ${message}\t(line contents: "${lineContents}")`;
    }
}

class CSVExportSettings {
    /**
     * @param {!string} conversionSetting CONVERSION_SETTINGS str determining reading conversion behavior
     * @param {!string} conductivitySetting CONDUCTIVITY_SETTINGS str determining whether to include soil conductivity
     */
    constructor(conversionSetting=CONVERSION_SETTINGS.ONLY_CONVERTED, conductivitySetting=CONDUCTIVITY_SETTINGS.PRINT_NA) {
        this.conversionSetting = conversionSetting;
        this.conductivitySetting = conductivitySetting;
    }
}

class Parser {
    /**
     * @param {?Reading[]} readings array of sensor readings
     * @param {?ParseWarning[]} warnings array of log read warnings
     * @param {?Error[]} errors array of log read errors
     */
    constructor(readings=[], warnings=[], errors=[]) {
        /** @type {!Reading[]} */
        this.readings = readings;
        /** @type {!ParseWarning[]} */
        this.warnings = warnings;
        /** @type {!Error[]} */
        this.errors = errors;
        /** @type {!number} */
        this.lineIdx = 0;
        /** @type {!string[]} */
        this.lines = [];
    }

    /**
     * @returns {?Reading} non-assignable reference to the most recent reading, or null if there is none
     */
    latestReading() {
        if (this.readings.length === 0) {
            return null;
        }
        return this.readings[this.readings.length - 1];
    }

    /**
     * @returns {!string} the contents of the current line
     */
    currentLine() {
        return this.lines[this.lineIdx];
    }

    /**
     * Log a warning (without throwing) to the warnings array.
     * @param {!string} message warning message to record
     */
    logWarning(message) {
        this.warnings.push(new ParseWarning(this.lineIdx, this.currentLine(), message));
    }

    /**
     * Throw a ParseError with the provided message & current line number/contents.
     * Do not log the error in the errors array.
     * @param {!string} message message to give the error
     */
    throwError(message) {
        throw new ParseError(this.lineIdx, this.currentLine(), message);
    }

    /**
     * Split the provided string.
     * Log a warning if the split results in more elements than the maximum.
     * Throw a ParseError if the split results in fewer elements than the minimum.
     * If no maximum is provided, the maximum is initialized to the provided minimum.
     * @param {!string} strToSplit original string to split
     * @param {!string} separator split separator character(s)
     * @param {!number} minSplitCount minimum allowable number of split elements
     * @param {?number} maxSplitCount maximum expected number of split elements (default: minSplitCount)
     * @returns {!string[]} the resulting split array
     * @throws a ParseError if the split results in fewer elements than expected
     */
    safeSplit(strToSplit, separator, minSplitCount, maxSplitCount=null) {
        if (maxSplitCount === null) {
            maxSplitCount = minSplitCount;
        }

        /** @type {!string[]} */
        let split = strToSplit.split(separator);
        if (split.length > maxSplitCount) {
            this.logWarning(`Expected ${minSplitCount}-${maxSplitCount} segments separated by "${separator}", but found more (in "${strToSplit}")`);
        }
        else if (split.length < minSplitCount) {
            this.throwError(`Expected ${minSplitCount}-${maxSplitCount} segments separated by "${separator}", but found fewer (in "${strToSplit}")`);
        }
        return split;
    }

    /**
     * Parse the provided string into an int.
     * Throw a ParseError if the parse fails.
     * @param {!string} strToParse original string to parse
     * @param {!string} fieldName name of field whose data is being parsed
     * @returns {!number} the resulting parsed integer, or NaN
     * @throws a ParseError if the parse fails
     */
    safeParseInt(strToParse, fieldName) {
        const intResult = parseInt(strToParse);
        if (strToParse.includes('.') || isNaN(intResult)) {
            this.throwError(`Expected ${fieldName} specifier to contain an integer, instead found "${strToParse}"`);
        }
        return intResult;
    }

    /**
     * Parse the provided string into an float.
     * Throw a ParseError if the parse fails.
     * @param {!string} strToParse original string to parse
     * @param {!string} fieldName name of field whose data is being parsed
     * @returns {!number} the resulting parsed float, or NaN
     * @throws a ParseError if the parse fails
     */
    safeParseFloat(strToParse, fieldName) {
        const floatResult = parseFloat(strToParse);
        if (isNaN(floatResult)) {
            this.throwError(`Expected ${fieldName} specifier to contain an float (rational number), instead found "${strToParse}"`);
        }
        return floatResult;
    }

    /**
     * Parses the data line located at this.lineIdx, throwing on error.
     * @param {!number} startYear the year in which the first logged reading was taken
     * @throws a ParseError if parsing this line fails
     */
    parseCurrentDataLine(startYear) {
        const lineSplit =  this.currentLine().split('\t');
        // console.debug(`Processing line: ${line}`);

        // Parse date
        const [date, time] = this.safeSplit(lineSplit[0], ' ', 2);
        const [monthStr, dayStr] = this.safeSplit(date, '-', 2);
        const [hourStr, minuteStr] = this.safeSplit(time, ':', 2);

        let month = this.safeParseInt(monthStr, 'month');
        const day = this.safeParseInt(dayStr, 'day');
        const hour = this.safeParseInt(hourStr, 'hour');
        const minute = this.safeParseInt(minuteStr, 'minute');

        if (month < 1 || 12 < month) {
            this.throwError(`Invalid month index (must be 1-12): ${month}`);
        }
        if (day < 1 || 31 < day) {
            this.throwError(`Invalid day number (must be 1-31): ${day}`);
        }
        if (hour < 0 || 23 < hour) {
            this.throwError(`Invalid hour number (must be 0-23): ${hour}`);
        }
        if (minute < 0 || 59 < minute) {
            this.throwError(`Invalid minute number (must be 0-59): ${minute}`);
        }

        month--;  // 1-indexed months in data => 0-indexed in JS

        let year = startYear;
        if (this.latestReading() !== null) {
            year = this.latestReading().datetime.getFullYear();
            if (this.latestReading().datetime.getMonth() > month) {
                // Month has decreased from last reading => we're in a new year
                year++;
            }
        }

        if (month == 1 && day == 29 && !isLeapYear(year)) {
            this.logWarning(`Leap day appearing in non-leap year (${year}); will record this date as March 1st (can cause duplicate readings)`);
        }

        const newDatetime = new Date(year, month, day, hour, minute);
        if (this.latestReading() === null || this.latestReading().datetime.getTime() !== newDatetime.getTime()) {
            this.readings.push(new Reading(newDatetime));
        }

        if (lineSplit.length <= 1) {
            this.throwError('Line with valid data had no station ID or sensor data');
        }

        if (this.latestReading().station === null) {
            this.latestReading().station = lineSplit[1];
        }
        else if (this.latestReading().station !== lineSplit[1]) {
            // Same date but different station ID => treat as separate reading (from a different station)
            this.readings.push(new Reading(newDatetime));
        }

        if (lineSplit.length <= 2 || (lineSplit.length <= 3 && lineSplit[2] === '')) {
            // Some invalid lines like "11-11 22:00	AAA_M	"
            this.throwError(`Line with valid date & station had no sensor data`);
        }
        else if (lineSplit.length <= 3) {
            for (const [dataName, dataLabel] in Object.entries(DATA_LABELS)) {
                if (lineSplit[2] === dataLabel) {
                    this.throwError(`Line with valid date, station, & sensor reading label for ${dataName} had no sensor data`);
                }
            }
            this.throwError(`Line with valid date & station had invalid sensor reading label "${lineSplit[2]}" and no sensor data`);
        }
        // const firstValueSplit = this.safeSplit(lineSplit[3], ' ', 3);
        // const secondValueSplit = this.safeSplit(lineSplit[4], ' ', 3);

        // By this point, we have a split long enough for at least 1 measurement (lineSplit[3] exists)
        if (lineSplit[2] === DATA_LABELS.PARTICLES) {
            // 06-22 13:00	AAA_M	p	37.2011 µmol m-2*s-1
            const valueSplit = this.safeSplit(lineSplit[3], ' ', 1, 3);
            this.latestReading().particles = this.safeParseFloat(valueSplit[0], 'particles');

            if (5 <= lineSplit.length) {
                this.logWarning(`Unexpected extra characters after sensor reading`);
            }
        }
        else if (lineSplit[2] === DATA_LABELS.SNOW_DEPTH) {
            // 06-22 13:00	AAA_M	Snowdepth:	1570 mm
            const valueSplit = this.safeSplit(lineSplit[3], ' ', 1, 2);
            this.latestReading().snowDepth = this.safeParseInt(valueSplit[0], 'snow depth');

            if (5 <= lineSplit.length) {
                this.logWarning(`Unexpected extra characters after sensor reading`);
            }
        }
        else if (lineSplit[2] === DATA_LABELS.BATTERY) {
            // 06-22 13:00	AAA_M	Battery:	12.98 volts
            const valueSplit = this.safeSplit(lineSplit[3], ' ', 1, 2);
            this.latestReading().battery = this.safeParseFloat(valueSplit[0], 'battery voltage');

            if (5 <= lineSplit.length) {
                this.logWarning(`Unexpected extra characters after sensor reading`);
            }
        }
        else if (lineSplit[2] === DATA_LABELS.TEMP_AND_HUMIDITY) {
            // 06-22 13:00	AAA_M	TempRH:	19.10 *C	88.80 % hum
            const tempSplit = this.safeSplit(lineSplit[3], ' ', 1, 2);
            this.latestReading().tempAir = this.safeParseFloat(tempSplit[0], 'temperature');

            if (lineSplit.length <= 4) {
                // Terminal warning: this is somewhat expected behavior, but still kills the parse
                this.logWarning(`Temperature and humidity line only had a sensor reading for temperature`);
                return;
            }

            const humiditySplit = this.safeSplit(lineSplit[4], ' ', 1, 3);
            this.latestReading().humidity = this.safeParseFloat(humiditySplit[0], 'humidity');

            if (6 <= lineSplit.length) {
                this.logWarning(`Unexpected extra characters after sensor reading`);
            }
        }
        else if (lineSplit[2] === DATA_LABELS.SHALLOW_SOIL || lineSplit[2] === DATA_LABELS.DEEP_SOIL) {
            // 06-22 13:00	AAA_M	v	2533.49	14.2	27
            let soilReading = lineSplit[2] === DATA_LABELS.SHALLOW_SOIL ? this.latestReading().shallowSoil : this.latestReading().deepSoil;

            soilReading.vwc = this.safeParseFloat(lineSplit[3]);

            if (lineSplit.length <= 4) {
                // Terminal warning: this is somewhat expected behavior, but still kills the parse
                this.logWarning(`Shallow soil line only had a sensor reading for water content`);
                return;
            }

            soilReading.temperature = this.safeParseFloat(lineSplit[4]);

            if (lineSplit <= 5) {
                this.logWarning(`Shallow soil line only had a sensor reading for water content & temperature`);
                return;
            }

            soilReading.conductivity = this.safeParseInt(lineSplit[5]);

            if (7 <= lineSplit.length) {
                this.logWarning(`Unexpected extra characters after sensor reading`);
            }
        }
        else {
            this.throwError(`Line with valid date had invalid sensor reading label "${lineSplit[2]}", but it might have useful sensor data`);
        }
    }

    /**
     * @param {!string} rawText log text to parse
     * @param {!number} startYear the 4-digit year that the first reading takes place in
     */
    parse(rawText, startYear) {
        const text = rawText.replace(/\r/g, '');
        this.lines = text.split('\n');

        for (this.lineIdx = 0; this.lineIdx < this.lines.length; this.lineIdx++) {
            const line = this.lines[this.lineIdx].trim();

            if (!line.includes(' ') && !line.includes('\t')) {
                // Assume lines w/o whitespace are comments/reboot notifications
                continue;
            }

            try {
                this.parseCurrentDataLine(startYear);
            }
            catch (exception) {
                if (exception instanceof ParseError) {
                    this.errors.push(exception);
                }
                else {
                    this.errors.push(new ParseError(this.lineIdx, this.currentLine(), `Got code error (see dev tools log for more): ${exception.name}, ${exception.message}`));
                    exception.message += ` (line ${this.lineIdx})`;
                    console.error(exception);
                }
            }
        }
    }

    /**
     * @param {!CSVExportSettings} exportSettings
     * @returns the latest parse, formatted as a CSV file
     */
    toCSV(exportSettings) {
        let headers = '"station","year","month","day","time","DATETIME","Battery","Tair","RH","PAR",';

        let snowDepthHeaders = '';
        let shallowVWCHeaders = '';
        let deepVWCHeaders = '';
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH || exportSettings.conversionSetting === CONVERSION_SETTINGS.ONLY_OG) {
            snowDepthHeaders += '"SnowDepth_raw"';
            shallowVWCHeaders += '"VWC_surf_raw"';
            deepVWCHeaders += '"VWC_deep_raw"';
        }
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH) {
            snowDepthHeaders += ',';
            shallowVWCHeaders += ',';
            deepVWCHeaders += ',';
        }
        if (exportSettings.conversionSetting === CONVERSION_SETTINGS.BOTH || exportSettings.conversionSetting === CONVERSION_SETTINGS.ONLY_CONVERTED) {
            snowDepthHeaders += '"SnowDepth"';
            shallowVWCHeaders += '"VWC_surf"';
            deepVWCHeaders += '"VWC_deep"';
        }

        let conductivityHeaders = '';
        if (exportSettings.conductivitySetting !== CONDUCTIVITY_SETTINGS.EXCLUDE) {
            conductivityHeaders = ',"EC_surf","EC_deep"';
        }

        headers += `${snowDepthHeaders},"Tsoil_surf","Tsoil_deep",${shallowVWCHeaders},${deepVWCHeaders}${conductivityHeaders}`;

        return headers + '\n'
            + this.readings.map(reading => reading.toCSV(exportSettings)).join('\n')
            + '\n';
    }
}
