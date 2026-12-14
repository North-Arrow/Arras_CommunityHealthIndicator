export interface Icon {
    name: string;
    filename?: string;
}
export interface IndicatorConfig {
    legend?: {
        /** Short plain-language note for legends (e.g. bubble size + color scale). */
        narrative?: string;
        /** Unit line under the scale; overrides the wording taken from `title` (see legendUnits.ts). */
        caption?: string;
        /** Same as `caption`, for a point legend's color scale (`secondary-title`). */
        'secondary-caption'?: string;
        extra_layers?: {
            styling: any;
            layer_name?: string | null;
            html?: string | null;
            data_merge?: {
                source?: string;
                google_sheets_url?: string;
                /** Staging CSV; used on /dev when set. */
                dev_google_sheets_url?: string;
            };
        };
        [key: string]: any;
    };
    map?: {
        size?: string;
        color?: string | null;
    };
    data_source: {
        text: string;
        url: string;
    };
    extra_layers?: {
        layer_name?: string;
        html?: string | null;
        data_merge?: {
            source?: string;
            google_sheets_url?: string;
            dev_google_sheets_url?: string;
        };
    };

    timeline: any;
    popup: any;
    title: string;
    geotype: string | 'tract' | 'county' | 'school' | 'facility';
    short_name: string;
    geolevel: string;
    default: 'left' | 'right' | false;
    google_sheets_url: string;
    /** Optional staging CSV URL; used automatically on the /dev site when set. */
    dev_google_sheets_url?: string;
    google_sheets_data: any;
    source_name: string;
    layers: {
        [x: string]: any;
        main: string;
        outline: string;
        circle: string | null;
    };
    style?: {
        colors: any;
        min: {
            color: string;
            value: number;
        };
        max: {
            color: string;
            value: number;
        };
        mid?: {
            color: string;
            value: number;
        };
    };
    icons: Icon[];
}
