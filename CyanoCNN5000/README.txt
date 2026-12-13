Paired CNN  |  Synthetic response benchmark

The dashboard reads models/pair_cnn.npz directly. No training is needed.
Choose Image Upload on the main dashboard and use matching pre and post
images in Chamber_Bench. The eight demonstration scenes are separate from
the training, validation and test splits.

BUILD_FIELDS.cmd creates 5000 synthetic fields and cropped pairs inside
generated. TRAIN.cmd reads data/synthetic_dataset if present and otherwise
uses generated/CyanoCNN5000/data/synthetic_dataset. The CSV uses class_name
to identify the simulated response. The numeric source label 0 indicates a
response. The CNN converts that class into its positive training target.

TRAIN.cmd overwrites the two files in models. Back up those files first.
A model trained on these examples evaluates synthetic patterns only.
See the main README for the procedure, metrics and limitations.
