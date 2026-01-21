import {
    IExecuteFunctions,
    INodeExecutionData,
    INodeType,
    INodeTypeDescription,
    NodeOperationError,
} from 'n8n-workflow';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

export class PdfPro implements INodeType {
    description: INodeTypeDescription = {
        displayName: 'PDF Pro',
        name: 'pdfPro',
        icon: 'file:pdfPro.svg',
        group: ['transform'],
        version: 1,
        description: 'Professional PDF operations: Merge, Fill Forms, Stamp, and more.',
        defaults: {
            name: 'PDF Pro',
        },
        inputs: ['main'],
        outputs: ['main'],
        properties: [
            {
                displayName: 'Operation',
                name: 'operation',
                type: 'options',
                noDataExpression: true,
                options: [
                    {
                        name: 'Merge PDFs',
                        value: 'merge',
                        description: 'Combine multiple PDFs into one',
                    },
                    {
                        name: 'Form Fill',
                        value: 'fillForm',
                        description: 'Fill PDF form fields using JSON data',
                    },
                    {
                        name: 'Get Metadata',
                        value: 'getMetadata',
                        description: 'Extract title, author, page count',
                    },
                    {
                        name: 'Split PDF',
                        value: 'split',
                        description: 'Split a PDF into individual pages',
                    },
                    {
                        name: 'Apply Watermark',
                        value: 'watermark',
                        description: 'Add a text watermark to pages',
                    },
                ],
                default: 'merge',
            },
            // --- Merge Options ---
            {
                displayName: 'Input Data Field (Binary)',
                name: 'binaryPropertyName',
                type: 'string',
                default: 'data',
                required: true,
                displayOptions: {
                    show: {
                        operation: ['merge', 'split', 'fillForm', 'getMetadata', 'watermark'],
                    },
                },
                description: 'Name of the binary property containing the PDF',
            },
            // --- Form Fill Options ---
            {
                displayName: 'Form Data (JSON)',
                name: 'formData',
                type: 'json',
                default: '{}',
                displayOptions: {
                    show: {
                        operation: ['fillForm'],
                    },
                },
                description: 'JSON object where keys match PDF form field names and values are the text to fill',
            },
            {
                displayName: 'Flatten Form',
                name: 'flatten',
                type: 'boolean',
                default: true,
                displayOptions: {
                    show: {
                        operation: ['fillForm'],
                    },
                },
                description: 'Whether to make the form read-only after filling',
            },
            // --- Watermark Options ---
            {
                displayName: 'Watermark Text',
                name: 'watermarkText',
                type: 'string',
                default: 'CONFIDENTIAL',
                displayOptions: {
                    show: {
                        operation: ['watermark'],
                    },
                },
            },
        ],
    };

    async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
        const items = this.getInputData();
        const returnData: INodeExecutionData[] = [];
        const operation = this.getNodeParameter('operation', 0) as string;
        const binaryPropertyName = this.getNodeParameter('binaryPropertyName', 0) as string;

        if (operation === 'merge') {
            // Merge all inputs into ONE output item
            const mergedPdf = await PDFDocument.create();

            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                if (!item.binary || !item.binary[binaryPropertyName]) {
                    continue;
                }

                const binaryData = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
                try {
                    const pdf = await PDFDocument.load(binaryData);
                    const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
                    copiedPages.forEach((page) => mergedPdf.addPage(page));
                } catch (error) {
                    if (this.continueOnFail()) {
                        continue;
                    }
                    throw new NodeOperationError(this.getNode(), `Failed to load PDF at item ${i}: ${error instanceof Error ? error.message : 'Unknown error'}`);
                }
            }

            const savedPdf = await mergedPdf.save();
            const buffer = Buffer.from(savedPdf);

            const binaryData = await this.helpers.prepareBinaryData(buffer, 'merged.pdf', 'application/pdf');

            returnData.push({
                json: { success: true, pageCount: mergedPdf.getPageCount() },
                binary: { [binaryPropertyName]: binaryData },
            });

        } else {
            // Per-item operations
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                if (!item.binary || !item.binary[binaryPropertyName]) {
                    // Pass through if no binary data, or error? For now pass through with error note
                    returnData.push({ ...item, json: { ...item.json, error: 'No binary data found' } });
                    continue;
                }

                const binaryData = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
                let pdfDoc: PDFDocument;

                try {
                    pdfDoc = await PDFDocument.load(binaryData);
                } catch (error) {
                    throw new NodeOperationError(this.getNode(), `Invalid PDF file: ${error instanceof Error ? error.message : 'Unknown error'}`);
                }

                if (operation === 'fillForm') {
                    const formData = typeof this.getNodeParameter('formData', i) === 'object'
                        ? this.getNodeParameter('formData', i) as Record<string, string>
                        : JSON.parse(this.getNodeParameter('formData', i) as string);

                    const flatten = this.getNodeParameter('flatten', i) as boolean;
                    const form = pdfDoc.getForm();

                    // Auto-map JSON to Fields
                    for (const [key, value] of Object.entries(formData)) {
                        try {
                            const field = form.getTextField(key);
                            if (field) {
                                field.setText(String(value));
                            }
                        } catch (e) {
                            // Ignore if field not found or not text field (basic implementation)
                        }
                    }

                    if (flatten) {
                        form.flatten();
                    }

                    const savedPdf = await pdfDoc.save();
                    const buffer = Buffer.from(savedPdf);
                    const newBinary = await this.helpers.prepareBinaryData(buffer, 'filled.pdf', 'application/pdf');

                    returnData.push({
                        json: { ...item.json, filled: true },
                        binary: { ...item.binary, [binaryPropertyName]: newBinary },
                    });
                }

                else if (operation === 'getMetadata') {
                    const title = pdfDoc.getTitle();
                    const author = pdfDoc.getAuthor();
                    const subject = pdfDoc.getSubject();
                    const pageCount = pdfDoc.getPageCount();
                    const creationDate = pdfDoc.getCreationDate();

                    returnData.push({
                        json: {
                            ...item.json,
                            metadata: {
                                title,
                                author,
                                subject,
                                pageCount,
                                creationDate,
                            }
                        },
                        binary: item.binary
                    });
                }

                else if (operation === 'watermark') {
                    const text = this.getNodeParameter('watermarkText', i) as string;
                    const pages = pdfDoc.getPages();
                    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

                    for (const page of pages) {
                        const { width, height } = page.getSize();
                        const fontSize = 50;
                        page.drawText(text, {
                            x: width / 2 - (text.length * fontSize) / 4, // Rough centering
                            y: height / 2,
                            size: fontSize,
                            font: font,
                            color: rgb(0.95, 0.1, 0.1),
                            opacity: 0.3,
                            rotate: degrees(45),
                        });
                    }

                    const savedPdf = await pdfDoc.save();
                    const buffer = Buffer.from(savedPdf);
                    const newBinary = await this.helpers.prepareBinaryData(buffer, 'watermarked.pdf', 'application/pdf');

                    returnData.push({
                        json: { ...item.json, watermarked: true },
                        binary: { ...item.binary, [binaryPropertyName]: newBinary },
                    });
                }

                else if (operation === 'split') {
                    const pageCount = pdfDoc.getPageCount();
                    for (let p = 0; p < pageCount; p++) {
                        const newDoc = await PDFDocument.create();
                        const [copiedPage] = await newDoc.copyPages(pdfDoc, [p]);
                        newDoc.addPage(copiedPage);

                        const savedPdf = await newDoc.save();
                        const buffer = Buffer.from(savedPdf);
                        const newBinary = await this.helpers.prepareBinaryData(buffer, `page_${p + 1}.pdf`, 'application/pdf');

                        returnData.push({
                            json: { ...item.json, pageNumber: p + 1, totalPages: pageCount },
                            binary: { ...item.binary, [binaryPropertyName]: newBinary },
                        });
                    }
                }
            }
        }

        return [returnData];
    }
}
