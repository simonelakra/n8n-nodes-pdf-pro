import { PDFDocument } from 'pdf-lib';
import { PdfPro } from '../nodes/PdfPro/PdfPro.node';
import { IExecuteFunctions } from 'n8n-workflow';
import * as fs from 'fs';
import * as path from 'path';

async function createTemplatePdf(): Promise<Buffer> {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 400]);
    const form = doc.getForm();

    page.drawText('INVOICE', { x: 50, y: 350, size: 30 });

    const nameField = form.createTextField('clientName');
    nameField.setText('Client Name Here');
    nameField.addToPage(page, { x: 50, y: 300, width: 200, height: 20 });

    const amountField = form.createTextField('amount');
    amountField.setText('0.00');
    amountField.addToPage(page, { x: 50, y: 250, width: 100, height: 20 });

    return Buffer.from(await doc.save());
}

async function runSimulation() {
    console.log('🚀 Starting PDF Pro Simulation...');

    // 1. Create a dummy template PDF
    console.log('📝 Creating Template PDF...');
    const templateBuffer = await createTemplatePdf();
    const templatePath = path.join(__dirname, 'template.pdf');
    fs.writeFileSync(templatePath, templateBuffer);
    console.log(`   Saved template to ${templatePath}`);

    // 2. Mock n8n Environment
    const pdfPro = new PdfPro();
    const mockExecuteFunctions = {
        getNodeParameter: (param: string) => {
            if (param === 'operation') return 'fillForm';
            if (param === 'binaryPropertyName') return 'data';
            if (param === 'formData') return { clientName: 'ACME Corp', amount: '$9,999.00' };
            if (param === 'flatten') return true;
            return undefined;
        },
        getInputData: () => [{
            json: {},
            binary: {
                data: {
                    data: templateBuffer.toString('base64'),
                    mimeType: 'application/pdf',
                }
            }
        }],
        helpers: {
            getBinaryDataBuffer: async () => templateBuffer,
            prepareBinaryData: async (buffer: Buffer) => ({
                data: buffer.toString('base64'),
                mimeType: 'application/pdf',
            }),
        },
        continueOnFail: () => false,
        getNode: () => ({ name: 'PDF Pro' }),
    } as unknown as IExecuteFunctions;

    // 3. Execute "Form Fill" Operation
    console.log('⚙️ Executing Node: Form Fill...');
    const result = await pdfPro.execute.call(mockExecuteFunctions);

    if (result[0][0].binary && result[0][0].binary.data) {
        const outputBuffer = Buffer.from(result[0][0].binary.data.data, 'base64');
        const outputPath = path.join(__dirname, 'output_invoice.pdf');
        fs.writeFileSync(outputPath, outputBuffer);
        console.log(`✅ Success! Generated Invoice saved to: ${outputPath}`);
    } else {
        console.error('❌ Failed: No binary data returned');
    }
}

runSimulation().catch(console.error);
